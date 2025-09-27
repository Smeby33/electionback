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
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 15);
    return `req_${timestamp}_${random}`;
}

// Middleware de logging détaillé pour toutes les routes
router.use((req, res, next) => {
    req.requestId = generateRequestId();
    
    console.log(`\n🏛️ [${new Date().toISOString()}] NOUVELLE REQUÊTE REPRÉSENTANTS - ${req.requestId}`);
    console.log(`📍 Route: ${req.method} ${req.originalUrl}`);
    console.log(`🌐 IP: ${req.ip}`);
    console.log(`📊 Headers:`, {
        'user-agent': req.get('User-Agent'),
        'content-type': req.get('Content-Type'),
        'authorization': req.get('Authorization') ? 'PRÉSENT' : 'ABSENT'
    });
    console.log(`📦 Body:`, req.body);
    console.log(`📋 Params:`, req.params);
    console.log(`🔗 Query:`, req.query);
    console.log('----------------------------------------');

    // Middleware pour logger les réponses
    const originalSend = res.send;
    res.send = function(data) {
        console.log(`\n✅ [${new Date().toISOString()}] RÉPONSE REPRÉSENTANTS - ${req.requestId}`);
        console.log(`🏷️  Status: ${res.statusCode}`);
        console.log(`📤 Taille: ${Buffer.byteLength(data)} bytes`);
        console.log(`⏱️  Durée: ${Date.now() - parseInt(req.requestId.split('_')[1])}ms`);
        console.log(`📄 Données:`, data);
        console.log('========================================\n');
        originalSend.call(this, data);
    };

    next();
});

// Autoriser CORS pour toutes les routes de ce router
router.use(cors());

// 📌 Créer un nouveau représentant
router.post('/creer', async (req, res) => {
    try {
        const { 
            nom,
            candidat_id,
            bureau_vote_id,
            type,
            statut,
            telephone,
            observations 
        } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Création d'un nouveau représentant`);
        console.log(`📥 [${req.requestId}] Données reçues:`, { 
            nom, candidat_id, bureau_vote_id, type, statut, telephone 
        });
        
        // Validation des champs obligatoires
        if (!nom || !candidat_id || !bureau_vote_id) {
            console.log(`❌ [${req.requestId}] Champs obligatoires manquants`);
            return res.status(400).json({ 
                error: 'Les champs nom, candidat_id et bureau_vote_id sont requis',
                requestId: req.requestId
            });
        }

        // Validation du type
        const validTypes = ['titulaire', 'suppleant'];
        const representantType = type || 'titulaire';
        if (!validTypes.includes(representantType)) {
            return res.status(400).json({ 
                error: 'Type invalide. Types valides: ' + validTypes.join(', '),
                requestId: req.requestId
            });
        }

        // Validation du statut
        const validStatuts = ['affecte', 'en_attente', 'confirme', 'absent'];
        const representantStatut = statut || 'en_attente';
        if (!validStatuts.includes(representantStatut)) {
            return res.status(400).json({ 
                error: 'Statut invalide. Statuts valides: ' + validStatuts.join(', '),
                requestId: req.requestId
            });
        }

        // Vérifier que le candidat existe
        const [candidatExists] = await db.query('SELECT id, name FROM candidates WHERE id = ?', [candidat_id]);
        if (candidatExists.length === 0) {
            console.log(`❌ [${req.requestId}] Candidat non trouvé: ${candidat_id}`);
            return res.status(404).json({ 
                error: 'Candidat non trouvé',
                requestId: req.requestId
            });
        }

        // Vérifier que le bureau de vote existe
        const [bureauExists] = await db.query('SELECT id, name FROM Bureaux_Votes WHERE id = ?', [bureau_vote_id]);
        if (bureauExists.length === 0) {
            console.log(`❌ [${req.requestId}] Bureau de vote non trouvé: ${bureau_vote_id}`);
            return res.status(404).json({ 
                error: 'Bureau de vote non trouvé',
                requestId: req.requestId
            });
        }

        // Vérifier l'unicité (un seul titulaire/suppléant par candidat par bureau)
        const [existingRepresentant] = await db.query(
            'SELECT id FROM representants WHERE candidat_id = ? AND bureau_vote_id = ? AND type = ?',
            [candidat_id, bureau_vote_id, representantType]
        );
        
        if (existingRepresentant.length > 0) {
            return res.status(400).json({ 
                error: `Un représentant ${representantType} existe déjà pour ce candidat dans ce bureau de vote`,
                requestId: req.requestId
            });
        }

        // Générer un ID unique
        const representantId = generateCustomId();

        // Insérer le nouveau représentant
        const insertQuery = `
            INSERT INTO representants (
                id, nom, candidat_id, bureau_vote_id, type, statut, telephone, observations
            ) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;
        
        const insertParams = [
            representantId, nom, candidat_id, bureau_vote_id, representantType, 
            representantStatut, telephone || null, observations || null
        ];
        
        console.log(`📝 [${req.requestId}] Insertion représentant:`, {
            id: representantId, nom, type: representantType, statut: representantStatut
        });

        await db.query(insertQuery, insertParams);
        
        // Récupérer le représentant créé avec les informations liées
        const selectQuery = `
            SELECT r.*, 
                   c.name as candidat_name,
                   b.name as bureau_name,
                   cv.name as centre_name
            FROM representants r
            LEFT JOIN candidates c ON r.candidat_id = c.id
            LEFT JOIN Bureaux_Votes b ON r.bureau_vote_id = b.id
            LEFT JOIN Centre_Votes cv ON b.centre_id = cv.id
            WHERE r.id = ?
        `;
        const [representantDetails] = await db.query(selectQuery, [representantId]);

        console.log(`✅ [${req.requestId}] Représentant créé avec succès: ${nom} (${representantId})`);
        
        res.status(201).json({
            success: true,
            message: 'Représentant créé avec succès',
            id: representantId,
            representant: representantDetails[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR création représentant:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la création du représentant',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer tous les représentants
router.get('/recuperer-tout', async (req, res) => {
    try {
        const { candidat_id, bureau_vote_id, type, statut, limit } = req.query;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération de tous les représentants`);
        console.log(`📥 [${req.requestId}] Filtres:`, { candidat_id, bureau_vote_id, type, statut, limit });
        
        let query = `
            SELECT r.*, 
                   c.name as candidat_name,
                   b.name as bureau_name,
                   cv.name as centre_name,
                   cv.address as centre_address
            FROM representants r
            LEFT JOIN candidates c ON r.candidat_id = c.id
            LEFT JOIN Bureaux_Votes b ON r.bureau_vote_id = b.id
            LEFT JOIN Centre_Votes cv ON b.centre_id = cv.id
            WHERE 1=1
        `;
        const queryParams = [];

        if (candidat_id) {
            query += ' AND r.candidat_id = ?';
            queryParams.push(candidat_id);
        }
        
        if (bureau_vote_id) {
            query += ' AND r.bureau_vote_id = ?';
            queryParams.push(bureau_vote_id);
        }

        if (type) {
            query += ' AND r.type = ?';
            queryParams.push(type);
        }

        if (statut) {
            query += ' AND r.statut = ?';
            queryParams.push(statut);
        }

        query += ' ORDER BY r.date_affectation DESC, r.nom ASC';

        if (limit && !isNaN(parseInt(limit))) {
            query += ' LIMIT ?';
            queryParams.push(parseInt(limit));
        }

        const [results] = await db.query(query, queryParams);
        console.log(`✅ [${req.requestId}] ${results.length} représentants récupérés`);
        
        res.json({
            success: true,
            message: 'Représentants récupérés avec succès',
            data: results,
            count: results.length,
            filters: { candidat_id, bureau_vote_id, type, statut, limit },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération représentants:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer un représentant par ID
router.get('/recuperer/:id', async (req, res) => {
    try {
        const representantId = req.params.id;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération représentant ID: ${representantId}`);
        
        const selectQuery = `
            SELECT r.*, 
                   c.name as candidat_name, c.party as candidat_party,
                   b.name as bureau_name, b.registered_voters,
                   cv.name as centre_name, cv.address as centre_address
            FROM representants r
            LEFT JOIN candidates c ON r.candidat_id = c.id
            LEFT JOIN Bureaux_Votes b ON r.bureau_vote_id = b.id
            LEFT JOIN Centre_Votes cv ON b.centre_id = cv.id
            WHERE r.id = ?
        `;
        
        const [result] = await db.query(selectQuery, [representantId]);
        
        if (result.length === 0) {
            console.log(`❌ [${req.requestId}] Représentant non trouvé: ${representantId}`);
            return res.status(404).json({ 
                error: 'Représentant non trouvé',
                requestId: req.requestId
            });
        }
        
        console.log(`✅ [${req.requestId}] Représentant trouvé: ${result[0].nom}`);
        
        res.json({
            success: true,
            message: 'Représentant récupéré avec succès',
            data: result[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération représentant:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Modifier un représentant (PATCH)
router.patch('/modifier/:id', async (req, res) => {
    try {
        const representantId = req.params.id;
        const { nom, type, statut, telephone, observations } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Modification représentant ID: ${representantId}`);
        console.log(`📥 [${req.requestId}] Données à modifier:`, { nom, type, statut, telephone });
        
        // Vérifier que le représentant existe
        const [representantExists] = await db.query('SELECT * FROM representants WHERE id = ?', [representantId]);
        if (representantExists.length === 0) {
            console.log(`❌ [${req.requestId}] Représentant non trouvé: ${representantId}`);
            return res.status(404).json({ 
                error: 'Représentant non trouvé',
                requestId: req.requestId
            });
        }

        const originalRepresentant = representantExists[0];

        // Validation du type si fourni
        if (type !== undefined) {
            const validTypes = ['titulaire', 'suppleant'];
            if (!validTypes.includes(type)) {
                return res.status(400).json({ 
                    error: 'Type invalide. Types valides: ' + validTypes.join(', '),
                    requestId: req.requestId
                });
            }

            // Vérifier l'unicité si le type change
            if (type !== originalRepresentant.type) {
                const [existingType] = await db.query(
                    'SELECT id FROM representants WHERE candidat_id = ? AND bureau_vote_id = ? AND type = ? AND id != ?',
                    [originalRepresentant.candidat_id, originalRepresentant.bureau_vote_id, type, representantId]
                );
                
                if (existingType.length > 0) {
                    return res.status(400).json({ 
                        error: `Un représentant ${type} existe déjà pour ce candidat dans ce bureau de vote`,
                        requestId: req.requestId
                    });
                }
            }
        }

        // Validation du statut si fourni
        if (statut !== undefined) {
            const validStatuts = ['affecte', 'en_attente', 'confirme', 'absent'];
            if (!validStatuts.includes(statut)) {
                return res.status(400).json({ 
                    error: 'Statut invalide. Statuts valides: ' + validStatuts.join(', '),
                    requestId: req.requestId
                });
            }
        }

        // Construire la requête de mise à jour dynamiquement
        const updates = [];
        const params = [];
        const changes = {};
        
        if (nom !== undefined && nom !== originalRepresentant.nom) {
            updates.push('nom = ?');
            params.push(nom);
            changes.nom = { from: originalRepresentant.nom, to: nom };
        }
        
        if (type !== undefined && type !== originalRepresentant.type) {
            updates.push('type = ?');
            params.push(type);
            changes.type = { from: originalRepresentant.type, to: type };
        }
        
        if (statut !== undefined && statut !== originalRepresentant.statut) {
            updates.push('statut = ?');
            params.push(statut);
            changes.statut = { from: originalRepresentant.statut, to: statut };
        }

        if (telephone !== undefined && telephone !== originalRepresentant.telephone) {
            updates.push('telephone = ?');
            params.push(telephone);
            changes.telephone = { from: originalRepresentant.telephone, to: telephone };
        }

        if (observations !== undefined && observations !== originalRepresentant.observations) {
            updates.push('observations = ?');
            params.push(observations);
            changes.observations = { from: originalRepresentant.observations, to: observations };
        }

        if (updates.length === 0) {
            console.log(`⚠️ [${req.requestId}] Aucune modification nécessaire`);
            return res.json({
                success: true,
                message: 'Aucune modification nécessaire - Représentant inchangé',
                data: originalRepresentant,
                changes: {},
                requestId: req.requestId
            });
        }

        // Ajouter updated_at et l'ID pour la clause WHERE
        updates.push('updated_at = CURRENT_TIMESTAMP');
        params.push(representantId);

        const updateQuery = `UPDATE representants SET ${updates.join(', ')} WHERE id = ?`;
        
        console.log(`📝 [${req.requestId}] Mise à jour représentant:`, { 
            changes: Object.keys(changes), 
            updates: updates.slice(0, -1) 
        });

        await db.query(updateQuery, params);
        
        // Récupérer le représentant mis à jour
        const selectQuery = `
            SELECT r.*, 
                   c.name as candidat_name,
                   b.name as bureau_name,
                   cv.name as centre_name
            FROM representants r
            LEFT JOIN candidates c ON r.candidat_id = c.id
            LEFT JOIN Bureaux_Votes b ON r.bureau_vote_id = b.id
            LEFT JOIN Centre_Votes cv ON b.centre_id = cv.id
            WHERE r.id = ?
        `;
        const [updatedRepresentant] = await db.query(selectQuery, [representantId]);

        console.log(`✅ [${req.requestId}] Représentant modifié avec succès: ${representantId}`);
        console.log(`📊 [${req.requestId}] Changements appliqués:`, changes);
        
        res.json({
            success: true,
            message: 'Représentant modifié avec succès',
            data: updatedRepresentant[0],
            changes: changes,
            modified_fields: Object.keys(changes).length,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR modification représentant:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la modification du représentant',
            requestId: req.requestId
        });
    }
});

// 📌 Supprimer un représentant
router.delete('/supprimer/:id', async (req, res) => {
    try {
        const representantId = req.params.id;
        console.log(`🗑️ [${req.requestId}] DÉBUT - Suppression représentant: ${representantId}`);

        // Vérifier que le représentant existe et récupérer ses informations
        const [representantExists] = await db.query(`
            SELECT r.*, 
                   c.name as candidat_name,
                   b.name as bureau_name
            FROM representants r
            LEFT JOIN candidates c ON r.candidat_id = c.id
            LEFT JOIN Bureaux_Votes b ON r.bureau_vote_id = b.id
            WHERE r.id = ?
        `, [representantId]);
        
        if (representantExists.length === 0) {
            console.log(`❌ [${req.requestId}] Représentant non trouvé: ${representantId}`);
            return res.status(404).json({ 
                error: 'Représentant non trouvé',
                requestId: req.requestId
            });
        }

        const representantInfo = representantExists[0];
        console.log(`✅ [${req.requestId}] Représentant trouvé: ${representantInfo.nom}`);

        // Effectuer la suppression
        const [result] = await db.query('DELETE FROM representants WHERE id = ?', [representantId]);
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Représentant non trouvé',
                requestId: req.requestId
            });
        }
        
        console.log(`✅ [${req.requestId}] Représentant supprimé: ${representantId}`);
        res.json({
            success: true,
            message: 'Représentant supprimé avec succès',
            deleted_representant: {
                id: representantId,
                nom: representantInfo.nom,
                type: representantInfo.type,
                candidat_name: representantInfo.candidat_name,
                bureau_name: representantInfo.bureau_name
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR suppression représentant:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la suppression du représentant',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les représentants par candidat
router.get('/candidat/:candidatId', async (req, res) => {
    try {
        const candidatId = req.params.candidatId;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération représentants pour candidat: ${candidatId}`);
        
        const selectQuery = `
            SELECT r.*, 
                   b.name as bureau_name,
                   cv.name as centre_name, cv.address as centre_address
            FROM representants r
            LEFT JOIN Bureaux_Votes b ON r.bureau_vote_id = b.id
            LEFT JOIN Centre_Votes cv ON b.centre_id = cv.id
            WHERE r.candidat_id = ?
            ORDER BY r.type ASC, r.statut ASC
        `;
        
        const [results] = await db.query(selectQuery, [candidatId]);
        
        console.log(`✅ [${req.requestId}] ${results.length} représentants trouvés pour le candidat`);
        
        res.json({
            success: true,
            message: 'Représentants du candidat récupérés avec succès',
            data: results,
            count: results.length,
            candidatId: candidatId,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération représentants candidat:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les représentants par bureau de vote
router.get('/bureau/:bureauId', async (req, res) => {
    try {
        const bureauId = req.params.bureauId;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération représentants pour bureau: ${bureauId}`);
        
        const selectQuery = `
            SELECT r.*, 
                   c.name as candidat_name, c.party as candidat_party
            FROM representants r
            LEFT JOIN candidates c ON r.candidat_id = c.id
            WHERE r.bureau_vote_id = ?
            ORDER BY c.name ASC, r.type ASC
        `;
        
        const [results] = await db.query(selectQuery, [bureauId]);
        
        console.log(`✅ [${req.requestId}] ${results.length} représentants trouvés pour le bureau`);
        
        res.json({
            success: true,
            message: 'Représentants du bureau récupérés avec succès',
            data: results,
            count: results.length,
            bureauId: bureauId,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération représentants bureau:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Statistiques des représentants
router.get('/stats/general', async (req, res) => {
    try {
        console.log(`📊 [${req.requestId}] DÉBUT - Récupération statistiques représentants`);
        
        // Total représentants
        const [totalCount] = await db.query('SELECT COUNT(*) as total FROM representants');
        
        // Répartition par type
        const [typeStats] = await db.query(`
            SELECT type, COUNT(*) as count 
            FROM representants 
            GROUP BY type
        `);
        
        // Répartition par statut
        const [statutStats] = await db.query(`
            SELECT statut, COUNT(*) as count 
            FROM representants 
            GROUP BY statut
        `);
        
        // Représentants récents (7 derniers jours)
        const [recentCount] = await db.query(`
            SELECT COUNT(*) as count 
            FROM representants 
            WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
        `);
        
        // Top candidats par nombre de représentants
        const [topCandidats] = await db.query(`
            SELECT c.name as candidat_name, c.party, COUNT(r.id) as representant_count
            FROM representants r
            LEFT JOIN candidates c ON r.candidat_id = c.id
            GROUP BY r.candidat_id, c.name, c.party
            ORDER BY representant_count DESC
            LIMIT 10
        `);

        const stats = {
            total_representants: totalCount[0].total,
            repartition_type: typeStats.reduce((acc, item) => {
                acc[item.type] = item.count;
                return acc;
            }, {}),
            repartition_statut: statutStats.reduce((acc, item) => {
                acc[item.statut] = item.count;
                return acc;
            }, {}),
            representants_recents_7j: recentCount[0].count,
            top_candidats: topCandidats
        };
        
        console.log(`✅ [${req.requestId}] Statistiques générées:`, stats);
        
        res.json({
            success: true,
            message: 'Statistiques des représentants récupérées avec succès',
            data: stats,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR statistiques représentants:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

module.exports = router;
