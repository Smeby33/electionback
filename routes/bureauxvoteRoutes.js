const express = require('express');
const cors = require('cors');
const db = require('../db');

const router = express.Router();

// Fonction pour générer un ID personnalisé (format: AxR542aRx)
function generateCustomId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < 9; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

// Fonction pour générer un ID de requête unique
function generateRequestId() {
    return 'req_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

// Middleware de logging détaillé pour toutes les routes
router.use((req, res, next) => {
    req.requestId = generateRequestId();
    const timestamp = new Date().toISOString();
    
    console.log(`
📊 [${timestamp}] NOUVELLE REQUÊTE BUREAUX DE VOTE - ${req.requestId}
📍 Route: ${req.method} ${req.originalUrl}
🌐 IP: ${req.ip || req.connection.remoteAddress}
📊 Headers: ${JSON.stringify({
        'user-agent': req.get('user-agent'),
        'content-type': req.get('content-type'),
        'authorization': req.get('authorization') ? '***PRÉSENT***' : 'ABSENT'
    }, null, 2)}
📦 Body: ${req.method !== 'GET' ? JSON.stringify(req.body, null, 2) : 'N/A'}
📋 Params: ${JSON.stringify(req.params)}
🔗 Query: ${JSON.stringify(req.query)}
----------------------------------------`);

    // Intercepter la réponse pour log
    const originalSend = res.send;
    res.send = function(data) {
        const endTimestamp = new Date().toISOString();
        console.log(`
✅ [${endTimestamp}] RÉPONSE BUREAUX DE VOTE - ${req.requestId}
🏷️  Status: ${res.statusCode}
📤 Taille: ${Buffer.byteLength(data)} bytes
⏱️  Durée: ${Date.now() - new Date(timestamp).getTime()}ms
📄 Données: ${typeof data === 'string' ? (data.length > 500 ? data.substring(0, 500) + '...[TRONQUÉ]' : data) : 'NON-STRING'}
========================================
`);
        originalSend.call(this, data);
    };

    next();
});

// Autoriser CORS pour toutes les routes de ce router
router.use(cors());

// ========================================
// 📌 ROUTES CRUD BUREAUX DE VOTE
// ========================================

// 📌 Créer un nouveau bureau de vote
router.post('/creer', async (req, res) => {
    try {
        const { 
            centre_id,
            name, 
            registered_voters,
            created_by 
        } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Création d'un nouveau bureau de vote`);
        console.log(`📥 [${req.requestId}] Données reçues:`, { 
            centre_id, name, registered_voters, created_by 
        });
        
        // Validation des champs obligatoires
        if (!centre_id || !name) {
            console.log(`❌ [${req.requestId}] Champs obligatoires manquants`);
            return res.status(400).json({ 
                error: 'Les champs centre_id et name sont requis',
                requestId: req.requestId
            });
        }

        // Validation des nombres
        if (registered_voters !== undefined && (typeof registered_voters !== 'number' || registered_voters < 0)) {
            return res.status(400).json({ 
                error: 'Le nombre d\'électeurs inscrits doit être un nombre positif ou zéro',
                requestId: req.requestId
            });
        }

        // Vérifier que l'utilisateur créateur existe si fourni
        if (created_by) {
            const [userExists] = await db.query('SELECT id FROM users WHERE id = ?', [created_by]);
            if (userExists.length === 0) {
                console.log(`❌ [${req.requestId}] Utilisateur créateur non trouvé: ${created_by}`);
                return res.status(404).json({ 
                    error: 'Utilisateur créateur non trouvé',
                    requestId: req.requestId
                });
            }
        }

        // Vérifier que le centre de vote existe et récupérer ses informations
        const [centreExists] = await db.query('SELECT id, name, registered_voters FROM Centre_Votes WHERE id = ?', [centre_id]);
        if (centreExists.length === 0) {
            console.log(`❌ [${req.requestId}] Centre de vote non trouvé: ${centre_id}`);
            return res.status(404).json({ 
                error: 'Centre de vote non trouvé',
                requestId: req.requestId
            });
        }

        const centre = centreExists[0];
        const centreMaxVoters = centre.registered_voters || 0;
        
        // Calculer la somme actuelle des électeurs inscrits dans tous les bureaux de ce centre
        const [currentSum] = await db.query(
            'SELECT COALESCE(SUM(registered_voters), 0) as total_registered FROM Bureaux_Votes WHERE centre_id = ?',
            [centre_id]
        );
        
        const currentTotalRegistered = parseInt(currentSum[0].total_registered) || 0;
        const newVotersCount = registered_voters || 0;
        const futureTotal = currentTotalRegistered + newVotersCount;
        
        console.log(`📊 [${req.requestId}] Vérification capacité centre:`, {
            centre_max: centreMaxVoters,
            current_bureaux_total: currentTotalRegistered,
            nouveau_bureau: newVotersCount,
            futur_total: futureTotal
        });
        
        // Vérifier que le total ne dépasse pas la capacité du centre
        if (futureTotal > centreMaxVoters) {
            console.log(`❌ [${req.requestId}] Dépassement capacité centre`);
            return res.status(400).json({ 
                error: `Capacité du centre dépassée. Maximum autorisé: ${centreMaxVoters}, Total actuel des bureaux: ${currentTotalRegistered}, Nouveau bureau: ${newVotersCount}, Total futur: ${futureTotal}`,
                details: {
                    centre_capacity: centreMaxVoters,
                    current_bureaux_total: currentTotalRegistered,
                    requested_voters: newVotersCount,
                    future_total: futureTotal,
                    available_capacity: centreMaxVoters - currentTotalRegistered
                },
                requestId: req.requestId
            });
        }
        
        console.log(`✅ [${req.requestId}] Capacité centre respectée - Disponible: ${centreMaxVoters - futureTotal} électeurs`);

        // Générer un ID unique
        const bureauId = generateCustomId();

        // Insérer le nouveau bureau de vote
        const insertQuery = `
            INSERT INTO Bureaux_Votes (
                id, centre_id, name, registered_voters, status, created_by
            ) 
            VALUES (?, ?, ?, ?, 'pending', ?)
        `;
        
        const insertParams = [
            bureauId, centre_id, name, registered_voters || 0, created_by || null
        ];
        
        console.log(`📝 [${req.requestId}] Insertion bureau de vote:`, {
            id: bureauId, centre_id, name, registered_voters: registered_voters || 0
        });

        await db.query(insertQuery, insertParams);
        
        // Récupérer le bureau créé avec les informations du centre et créateur
        const selectQuery = `
            SELECT b.*, c.name as centre_name, u.name as created_by_name
            FROM Bureaux_Votes b
            LEFT JOIN Centre_Votes c ON b.centre_id = c.id
            LEFT JOIN users u ON b.created_by = u.id
            WHERE b.id = ?
        `;
        const [bureauDetails] = await db.query(selectQuery, [bureauId]);

        console.log(`✅ [${req.requestId}] Bureau de vote créé avec succès: ${name} (${bureauId})`);
        
        res.status(201).json({
            success: true,
            message: 'Bureau de vote créé avec succès',
            id: bureauId,
            bureau: bureauDetails[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR création bureau de vote:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la création du bureau de vote',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer tous les bureaux de vote
router.get('/recuperer-tout', async (req, res) => {
    try {
        const { centre_id, status, limit } = req.query;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération de tous les bureaux de vote`);
        console.log(`📥 [${req.requestId}] Filtres:`, { centre_id, status, limit });
        
        let query = `
            SELECT b.*, 
                   c.name as centre_name, c.address as centre_address,
                   u.name as created_by_name 
            FROM Bureaux_Votes b
            LEFT JOIN Centre_Votes c ON b.centre_id = c.id
            LEFT JOIN users u ON b.created_by = u.id
            WHERE 1=1
        `;
        const queryParams = [];

        if (centre_id) {
            query += ' AND b.centre_id = ?';
            queryParams.push(centre_id);
        }
        
        if (status) {
            query += ' AND b.status = ?';
            queryParams.push(status);
        }

        query += ' ORDER BY b.created_at DESC';

        if (limit && !isNaN(parseInt(limit))) {
            query += ' LIMIT ?';
            queryParams.push(parseInt(limit));
        }

        const [results] = await db.query(query, queryParams);
        console.log(`✅ [${req.requestId}] ${results.length} bureaux de vote récupérés`);
        
        res.json({
            success: true,
            message: 'Bureaux de vote récupérés avec succès',
            data: results,
            count: results.length,
            filters: { centre_id, status, limit },
            requestId: req.requestId
        });
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération bureaux de vote:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer un bureau de vote par ID
router.get('/recuperer/:id', async (req, res) => {
    try {
        const bureauId = req.params.id;
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération bureau de vote ID: ${bureauId}`);
        
        const query = `
            SELECT b.*, 
                   c.name as centre_name, c.address as centre_address,
                   u.name as created_by_name 
            FROM Bureaux_Votes b
            LEFT JOIN Centre_Votes c ON b.centre_id = c.id
            LEFT JOIN users u ON b.created_by = u.id
            WHERE b.id = ?
        `;
        
        const [results] = await db.query(query, [bureauId]);
        
        if (results.length === 0) {
            console.log(`❌ [${req.requestId}] Bureau de vote non trouvé: ${bureauId}`);
            return res.status(404).json({ 
                error: 'Bureau de vote non trouvé',
                requestId: req.requestId
            });
        }

        console.log(`✅ [${req.requestId}] Bureau de vote trouvé: ${results[0].name}`);
        res.json({
            success: true,
            message: 'Bureau de vote récupéré avec succès',
            data: results[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération bureau de vote:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Modifier un bureau de vote
router.patch('/modifier/:id', async (req, res) => {
    try {
        const bureauId = req.params.id;
        const { 
            name, centre_id, registered_voters, status
        } = req.body;

        console.log(`🔄 [${req.requestId}] DÉBUT - Modification bureau de vote: ${bureauId}`);
        console.log(`📥 [${req.requestId}] Données à modifier:`, req.body);

        // Vérifier que le bureau existe
        const [bureauExists] = await db.query('SELECT * FROM Bureaux_Votes WHERE id = ?', [bureauId]);
        if (bureauExists.length === 0) {
            console.log(`❌ [${req.requestId}] Bureau de vote non trouvé: ${bureauId}`);
            return res.status(404).json({ 
                error: 'Bureau de vote non trouvé',
                requestId: req.requestId
            });
        }

        const currentBureau = bureauExists[0];
        console.log(`✅ [${req.requestId}] Bureau trouvé: ${currentBureau.name}`);

        // Validation du statut si fourni
        if (status) {
            const validStatuses = ['active', 'inactive', 'pending'];
            if (!validStatuses.includes(status)) {
                return res.status(400).json({ 
                    error: 'Statut invalide. Statuts valides: ' + validStatuses.join(', '),
                    requestId: req.requestId
                });
            }
        }

        // Validation des nombres
        if (registered_voters !== undefined && (typeof registered_voters !== 'number' || registered_voters < 0)) {
            return res.status(400).json({ 
                error: 'Le nombre d\'électeurs inscrits doit être un nombre positif ou zéro',
                requestId: req.requestId
            });
        }

        // Construire la mise à jour dynamique
        const updateFields = [];
        const updateValues = [];

        if (name) { updateFields.push('name = ?'); updateValues.push(name); }
        if (centre_id) { updateFields.push('centre_id = ?'); updateValues.push(centre_id); }
        if (registered_voters !== undefined) { updateFields.push('registered_voters = ?'); updateValues.push(registered_voters); }
        if (status) { updateFields.push('status = ?'); updateValues.push(status); }

        if (updateFields.length === 0) {
            return res.status(400).json({ 
                error: 'Aucun champ à mettre à jour',
                requestId: req.requestId
            });
        }

        // Vérifier le centre de vote si il change
        if (centre_id && centre_id !== currentBureau.centre_id) {
            const [centreExists] = await db.query('SELECT id FROM Centre_Votes WHERE id = ?', [centre_id]);
            if (centreExists.length === 0) {
                return res.status(404).json({ 
                    error: 'Centre de vote non trouvé',
                    requestId: req.requestId
                });
            }
        }

        // Validation de la capacité si le nombre d'électeurs ou le centre change
        if (registered_voters !== undefined || centre_id) {
            const targetCentreId = centre_id || currentBureau.centre_id;
            const newVotersCount = registered_voters !== undefined ? registered_voters : currentBureau.registered_voters;
            
            // Récupérer les informations du centre (ancien ou nouveau)
            const [centreInfo] = await db.query('SELECT id, name, registered_voters FROM Centre_Votes WHERE id = ?', [targetCentreId]);
            if (centreInfo.length === 0) {
                return res.status(404).json({ 
                    error: 'Centre de vote non trouvé',
                    requestId: req.requestId
                });
            }
            
            const centre = centreInfo[0];
            const centreMaxVoters = centre.registered_voters || 0;
            
            // Calculer la somme actuelle SANS le bureau en cours de modification
            const [currentSum] = await db.query(
                'SELECT COALESCE(SUM(registered_voters), 0) as total_registered FROM Bureaux_Votes WHERE centre_id = ? AND id != ?',
                [targetCentreId, bureauId]
            );
            
            const currentTotalRegistered = parseInt(currentSum[0].total_registered) || 0;
            const futureTotal = currentTotalRegistered + newVotersCount;
            
            console.log(`📊 [${req.requestId}] Vérification capacité centre (modification):`, {
                centre_max: centreMaxVoters,
                current_autres_bureaux: currentTotalRegistered,
                bureau_modifie: newVotersCount,
                futur_total: futureTotal
            });
            
            // Vérifier que le total ne dépasse pas la capacité du centre
            if (futureTotal > centreMaxVoters) {
                console.log(`❌ [${req.requestId}] Dépassement capacité centre lors de la modification`);
                return res.status(400).json({ 
                    error: `Capacité du centre dépassée. Maximum autorisé: ${centreMaxVoters}, Total autres bureaux: ${currentTotalRegistered}, Bureau modifié: ${newVotersCount}, Total futur: ${futureTotal}`,
                    details: {
                        centre_capacity: centreMaxVoters,
                        other_bureaux_total: currentTotalRegistered,
                        modified_bureau_voters: newVotersCount,
                        future_total: futureTotal,
                        available_capacity: centreMaxVoters - currentTotalRegistered
                    },
                    requestId: req.requestId
                });
            }
            
            console.log(`✅ [${req.requestId}] Capacité centre respectée après modification - Disponible: ${centreMaxVoters - futureTotal} électeurs`);
        }

        // Effectuer la mise à jour
        updateFields.push('updated_at = CURRENT_TIMESTAMP');
        updateValues.push(bureauId);
        const updateQuery = `UPDATE Bureaux_Votes SET ${updateFields.join(', ')} WHERE id = ?`;
        
        console.log(`📝 [${req.requestId}] Requête UPDATE:`, updateQuery);
        console.log(`📝 [${req.requestId}] Valeurs:`, updateValues);

        await db.query(updateQuery, updateValues);
        
        // Récupérer le bureau mis à jour
        const selectQuery = `
            SELECT b.*, 
                   c.name as centre_name, c.address as centre_address,
                   u.name as created_by_name 
            FROM Bureaux_Votes b
            LEFT JOIN Centre_Votes c ON b.centre_id = c.id
            LEFT JOIN users u ON b.created_by = u.id
            WHERE b.id = ?
        `;
        const [updatedBureau] = await db.query(selectQuery, [bureauId]);

        console.log(`✅ [${req.requestId}] Bureau de vote modifié: ${bureauId}`);
        res.json({
            success: true,
            message: 'Bureau de vote mis à jour avec succès',
            bureau: updatedBureau[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR modification bureau de vote:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Supprimer un bureau de vote
router.delete('/supprimer/:id', async (req, res) => {
    try {
        const bureauId = req.params.id;
        console.log(`🗑️ [${req.requestId}] DÉBUT - Suppression bureau de vote: ${bureauId}`);

        // Vérifier que le bureau existe
        const [bureauExists] = await db.query('SELECT * FROM Bureaux_Votes WHERE id = ?', [bureauId]);
        if (bureauExists.length === 0) {
            console.log(`❌ [${req.requestId}] Bureau de vote non trouvé: ${bureauId}`);
            return res.status(404).json({ 
                error: 'Bureau de vote non trouvé',
                requestId: req.requestId
            });
        }

        const currentBureau = bureauExists[0];
        console.log(`✅ [${req.requestId}] Bureau trouvé: ${currentBureau.name}`);

        // Effectuer la suppression (suppression physique)
        const [result] = await db.query('DELETE FROM Bureaux_Votes WHERE id = ?', [bureauId]);
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Bureau de vote non trouvé',
                requestId: req.requestId
            });
        }
        
        console.log(`✅ [${req.requestId}] Bureau de vote supprimé: ${bureauId}`);
        res.json({
            success: true,
            message: 'Bureau de vote supprimé avec succès',
            deletedBureau: {
                id: bureauId,
                name: currentBureau.name,
                centre_id: currentBureau.centre_id
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR suppression bureau de vote:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les bureaux de vote par centre
router.get('/centre/:centreId', async (req, res) => {
    try {
        const centreId = req.params.centreId;
        console.log(`🔍 [${req.requestId}] DÉBUT - Bureaux de vote pour centre: ${centreId}`);

        const query = `
            SELECT b.*, 
                   c.name as centre_name, c.address as centre_address,
                   u.name as created_by_name 
            FROM Bureaux_Votes b
            LEFT JOIN Centre_Votes c ON b.centre_id = c.id
            LEFT JOIN users u ON b.created_by = u.id
            WHERE b.centre_id = ?
            ORDER BY b.name
        `;
        
        const [results] = await db.query(query, [centreId]);
        console.log(`✅ [${req.requestId}] ${results.length} bureaux trouvés pour le centre`);
        
        res.json({
            success: true,
            message: 'Bureaux de vote récupérés pour le centre',
            data: results,
            count: results.length,
            centreId: centreId,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération par centre:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les bureaux de vote par statut
router.get('/statut/:statut', async (req, res) => {
    try {
        const status = req.params.statut;
        const validStatuses = ['active', 'inactive', 'pending'];
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Bureaux de vote par statut: ${status}`);
        
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ 
                error: 'Statut invalide. Statuts valides: ' + validStatuses.join(', '),
                requestId: req.requestId
            });
        }

        const query = `
            SELECT b.*, 
                   c.name as centre_name, c.address as centre_address,
                   u.name as created_by_name 
            FROM Bureaux_Votes b
            LEFT JOIN Centre_Votes c ON b.centre_id = c.id
            LEFT JOIN users u ON b.created_by = u.id
            WHERE b.status = ?
            ORDER BY b.name
        `;
        
        const [results] = await db.query(query, [status]);
        console.log(`✅ [${req.requestId}] ${results.length} bureaux trouvés avec statut ${status}`);
        
        res.json({
            success: true,
            message: `Bureaux de vote avec statut ${status} récupérés`,
            data: results,
            count: results.length,
            status: status,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération par statut:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Statistiques des bureaux de vote
router.get('/stats/general', async (req, res) => {
    console.log(`📊 [${req.requestId}] DÉBUT - Statistiques bureaux de vote`);
    
    try {
        const queries = [
            // Total bureaux
            'SELECT COUNT(*) as total FROM Bureaux_Votes',
            // Bureaux par statut
            'SELECT status, COUNT(*) as count FROM Bureaux_Votes GROUP BY status',
            // Total électeurs inscrits
            'SELECT SUM(registered_voters) as total_voters FROM Bureaux_Votes',
            // Bureaux récents (7 derniers jours)
            'SELECT COUNT(*) as recent FROM Bureaux_Votes WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)',
            // Bureaux par centre
            'SELECT c.name as centre_name, COUNT(b.id) as bureau_count FROM Bureaux_Votes b LEFT JOIN Centre_Votes c ON b.centre_id = c.id GROUP BY b.centre_id, c.name ORDER BY bureau_count DESC LIMIT 10'
        ];

        const [totalBureaux] = await db.query(queries[0]);
        const [byStatus] = await db.query(queries[1]);
        const [totals] = await db.query(queries[2]);
        const [recent] = await db.query(queries[3]);
        const [byCentre] = await db.query(queries[4]);

        const stats = {
            total_bureaux: totalBureaux[0].total,
            recent_bureaux: recent[0].recent,
            total_voters: totals[0].total_voters || 0,
            by_status: byStatus,
            top_centres: byCentre
        };

        console.log(`✅ [${req.requestId}] Statistiques bureaux de vote récupérées`);
        res.json({
            success: true,
            message: "Statistiques des bureaux de vote récupérées avec succès",
            stats: stats,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur statistiques bureaux:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

module.exports = router;