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
🏢 [${timestamp}] NOUVELLE REQUÊTE CENTRES DE VOTE - ${req.requestId}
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
✅ [${endTimestamp}] RÉPONSE CENTRES DE VOTE - ${req.requestId}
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
// 📌 ROUTES CRUD CENTRES DE VOTE
// ========================================

// 📌 Créer un nouveau centre de vote
router.post('/creer', async (req, res) => {
    try {
        const { 
            name, 
            location_id,
            department,
            address, 
            total_stations, 
            registered_voters, 
            latitude, 
            longitude, 
            created_by 
        } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Création d'un nouveau centre de vote`);
        console.log(`📥 [${req.requestId}] Données reçues:`, { 
            name, location_id, department, address, total_stations, registered_voters, 
            latitude, longitude, created_by 
        });
        
        // Validation des champs obligatoires
        if (!name || !location_id || !department || !address) {
            console.log(`❌ [${req.requestId}] Champs obligatoires manquants`);
            return res.status(400).json({ 
                error: 'Les champs name, location_id, department et address sont requis',
                requestId: req.requestId
            });
        }

        // Validation des nombres
        if (total_stations !== undefined && (typeof total_stations !== 'number' || total_stations < 0)) {
            return res.status(400).json({ 
                error: 'Le nombre de stations doit être un nombre positif ou zéro',
                requestId: req.requestId
            });
        }

        if (registered_voters !== undefined && (typeof registered_voters !== 'number' || registered_voters < 0)) {
            return res.status(400).json({ 
                error: 'Le nombre d\'électeurs inscrits doit être un nombre positif ou zéro',
                requestId: req.requestId
            });
        }

        // Validation des coordonnées GPS
        if (latitude !== undefined && (typeof latitude !== 'number' || latitude < -90 || latitude > 90)) {
            return res.status(400).json({ 
                error: 'La latitude doit être un nombre entre -90 et 90',
                requestId: req.requestId
            });
        }

        if (longitude !== undefined && (typeof longitude !== 'number' || longitude < -180 || longitude > 180)) {
            return res.status(400).json({ 
                error: 'La longitude doit être un nombre entre -180 et 180',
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

        // Vérifier que la localisation existe
        const [localisationExists] = await db.query('SELECT id FROM locations WHERE id = ?', [location_id]);
        if (localisationExists.length === 0) {
            console.log(`❌ [${req.requestId}] Localisation non trouvée: ${location_id}`);
            return res.status(404).json({ 
                error: 'Localisation non trouvée',
                requestId: req.requestId
            });
        }

        // Générer un ID unique
        const centreId = generateCustomId();

        // Insérer le nouveau centre de vote
        const insertQuery = `
            INSERT INTO Centre_Votes (
                id, name, location_id, department, address, total_stations, registered_voters, 
                status, latitude, longitude, created_by
            ) 
            VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
        `;
        
        const insertParams = [
            centreId, name, location_id, department, address, 
            total_stations || 0, registered_voters || 0,
            latitude || null, longitude || null, created_by || null
        ];
        
        console.log(`📝 [${req.requestId}] Insertion centre de vote:`, {
            id: centreId, name, location_id, department, address, 
            total_stations: total_stations || 0, registered_voters: registered_voters || 0
        });

        await db.query(insertQuery, insertParams);
        
        // Récupérer le centre créé avec les informations de localisation et créateur
        const selectQuery = `
            SELECT c.*, l.name as location_name, u.name as created_by_name
            FROM Centre_Votes c
            LEFT JOIN locations l ON c.location_id = l.id
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.id = ?
        `;
        const [centreDetails] = await db.query(selectQuery, [centreId]);

        console.log(`✅ [${req.requestId}] Centre de vote créé avec succès: ${name} (${centreId})`);
        
        res.status(201).json({
            success: true,
            message: 'Centre de vote créé avec succès',
            id: centreId,
            centre: centreDetails[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR création centre de vote:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la création du centre de vote',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer tous les centres de vote
router.get('/recuperer-tout', async (req, res) => {
    try {
        const { location_id, department, status, limit } = req.query;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération de tous les centres de vote`);
        console.log(`📥 [${req.requestId}] Filtres:`, { location_id, department, status, limit });
        
        let query = `
            SELECT c.*, 
                   l.name as location_name, l.code as location_code,
                   u.name as created_by_name 
            FROM Centre_Votes c
            LEFT JOIN locations l ON c.location_id = l.id
            LEFT JOIN users u ON c.created_by = u.id
            WHERE 1=1
        `;
        const queryParams = [];

        if (location_id) {
            query += ' AND c.location_id = ?';
            queryParams.push(location_id);
        }
        
        if (department) {
            query += ' AND c.department = ?';
            queryParams.push(department);
        }
        
        if (status) {
            query += ' AND c.status = ?';
            queryParams.push(status);
        }

        query += ' ORDER BY c.created_at DESC';

        if (limit && !isNaN(parseInt(limit))) {
            query += ' LIMIT ?';
            queryParams.push(parseInt(limit));
        }

        const [results] = await db.query(query, queryParams);
        console.log(`✅ [${req.requestId}] ${results.length} centres de vote récupérés`);
        
        res.json({
            success: true,
            message: 'Centres de vote récupérés avec succès',
            data: results,
            count: results.length,
            filters: { location_id, department, status, limit },
            requestId: req.requestId
        });
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération centres de vote:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer un centre de vote par ID
router.get('/recuperer/:id', async (req, res) => {
    try {
        const centreId = req.params.id;
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération centre de vote ID: ${centreId}`);
        
        const query = `
            SELECT c.*, 
                   l.name as location_name, l.code as location_code,
                   u.name as created_by_name 
            FROM Centre_Votes c
            LEFT JOIN locations l ON c.location_id = l.id
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.id = ?
        `;
        
        const [results] = await db.query(query, [centreId]);
        
        if (results.length === 0) {
            console.log(`❌ [${req.requestId}] Centre de vote non trouvé: ${centreId}`);
            return res.status(404).json({ 
                error: 'Centre de vote non trouvé',
                requestId: req.requestId
            });
        }

        console.log(`✅ [${req.requestId}] Centre de vote trouvé: ${results[0].name}`);
        res.json({
            success: true,
            message: 'Centre de vote récupéré avec succès',
            data: results[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération centre de vote:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Modifier un centre de vote
router.patch('/modifier/:id', async (req, res) => {
    try {
        const centreId = req.params.id;
        const { 
            name, location_id, department, address, total_stations, registered_voters,
            status, latitude, longitude 
        } = req.body;

        console.log(`🔄 [${req.requestId}] DÉBUT - Modification centre de vote: ${centreId}`);
        console.log(`📥 [${req.requestId}] Données à modifier:`, req.body);

        // Vérifier que le centre existe
        const [centreExists] = await db.query('SELECT * FROM Centre_Votes WHERE id = ?', [centreId]);
        if (centreExists.length === 0) {
            console.log(`❌ [${req.requestId}] Centre de vote non trouvé: ${centreId}`);
            return res.status(404).json({ 
                error: 'Centre de vote non trouvé',
                requestId: req.requestId
            });
        }

        const currentCentre = centreExists[0];
        console.log(`✅ [${req.requestId}] Centre trouvé: ${currentCentre.name}`);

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
        if (total_stations !== undefined && (typeof total_stations !== 'number' || total_stations < 0)) {
            return res.status(400).json({ 
                error: 'Le nombre de stations doit être un nombre positif ou zéro',
                requestId: req.requestId
            });
        }

        if (registered_voters !== undefined && (typeof registered_voters !== 'number' || registered_voters < 0)) {
            return res.status(400).json({ 
                error: 'Le nombre d\'électeurs inscrits doit être un nombre positif ou zéro',
                requestId: req.requestId
            });
        }

        // Validation des coordonnées (accepter les strings numériques)
        if (latitude !== undefined) {
            const lat = typeof latitude === 'string' ? parseFloat(latitude) : latitude;
            if (isNaN(lat) || lat < -90 || lat > 90) {
                return res.status(400).json({ 
                    error: 'La latitude doit être un nombre entre -90 et 90',
                    requestId: req.requestId
                });
            }
        }

        if (longitude !== undefined) {
            const lng = typeof longitude === 'string' ? parseFloat(longitude) : longitude;
            if (isNaN(lng) || lng < -180 || lng > 180) {
                return res.status(400).json({ 
                    error: 'La longitude doit être un nombre entre -180 et 180',
                    requestId: req.requestId
                });
            }
        }

        // Construire la mise à jour dynamique
        const updateFields = [];
        const updateValues = [];

        if (name) { updateFields.push('name = ?'); updateValues.push(name); }
        if (location_id) { updateFields.push('location_id = ?'); updateValues.push(location_id); }
        if (department) { updateFields.push('department = ?'); updateValues.push(department); }
        if (address) { updateFields.push('address = ?'); updateValues.push(address); }
        if (total_stations !== undefined) { updateFields.push('total_stations = ?'); updateValues.push(total_stations); }
        if (registered_voters !== undefined) { updateFields.push('registered_voters = ?'); updateValues.push(registered_voters); }
        if (status) { updateFields.push('status = ?'); updateValues.push(status); }
        if (latitude !== undefined) { 
            updateFields.push('latitude = ?'); 
            updateValues.push(typeof latitude === 'string' ? parseFloat(latitude) : latitude); 
        }
        if (longitude !== undefined) { 
            updateFields.push('longitude = ?'); 
            updateValues.push(typeof longitude === 'string' ? parseFloat(longitude) : longitude); 
        }

        if (updateFields.length === 0) {
            return res.status(400).json({ 
                error: 'Aucun champ à mettre à jour',
                requestId: req.requestId
            });
        }

        // Vérifier la localisation si elle change
        if (location_id && location_id !== currentCentre.location_id) {
            const [localisationExists] = await db.query('SELECT id FROM locations WHERE id = ?', [location_id]);
            if (localisationExists.length === 0) {
                return res.status(404).json({ 
                    error: 'Localisation non trouvée',
                    requestId: req.requestId
                });
            }
        }

        // Effectuer la mise à jour
        updateFields.push('updated_at = CURRENT_TIMESTAMP');
        updateValues.push(centreId);
        const updateQuery = `UPDATE Centre_Votes SET ${updateFields.join(', ')} WHERE id = ?`;
        
        console.log(`📝 [${req.requestId}] Requête UPDATE:`, updateQuery);
        console.log(`📝 [${req.requestId}] Valeurs:`, updateValues);

        await db.query(updateQuery, updateValues);
        
        // Récupérer le centre mis à jour
        const selectQuery = `
            SELECT c.*, 
                   l.name as location_name, l.code as location_code,
                   u.name as created_by_name 
            FROM Centre_Votes c
            LEFT JOIN locations l ON c.location_id = l.id
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.id = ?
        `;
        const [updatedCentre] = await db.query(selectQuery, [centreId]);

        console.log(`✅ [${req.requestId}] Centre de vote modifié: ${centreId}`);
        res.json({
            success: true,
            message: 'Centre de vote mis à jour avec succès',
            centre: updatedCentre[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR modification centre de vote:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Supprimer un centre de vote
router.delete('/supprimer/:id', async (req, res) => {
    try {
        const centreId = req.params.id;
        console.log(`🗑️ [${req.requestId}] DÉBUT - Suppression centre de vote: ${centreId}`);

        // Vérifier que le centre existe
        const [centreExists] = await db.query('SELECT * FROM Centre_Votes WHERE id = ?', [centreId]);
        if (centreExists.length === 0) {
            console.log(`❌ [${req.requestId}] Centre de vote non trouvé: ${centreId}`);
            return res.status(404).json({ 
                error: 'Centre de vote non trouvé',
                requestId: req.requestId
            });
        }

        const currentCentre = centreExists[0];
        console.log(`✅ [${req.requestId}] Centre trouvé: ${currentCentre.name}`);

        // Effectuer la suppression (suppression physique)
        const [result] = await db.query('DELETE FROM Centre_Votes WHERE id = ?', [centreId]);
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Centre de vote non trouvé',
                requestId: req.requestId
            });
        }
        
        console.log(`✅ [${req.requestId}] Centre de vote supprimé: ${centreId}`);
        res.json({
            success: true,
            message: 'Centre de vote supprimé avec succès',
            deletedCentre: {
                id: centreId,
                name: currentCentre.name,
                location_id: currentCentre.location_id
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR suppression centre de vote:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les centres de vote par localisation
router.get('/localisation/:localisationId', async (req, res) => {
    try {
        const localisationId = req.params.localisationId;
        console.log(`🔍 [${req.requestId}] DÉBUT - Centres de vote pour localisation: ${localisationId}`);

        const query = `
            SELECT c.*, 
                   l.name as location_name, l.code as location_code,
                   u.name as created_by_name 
            FROM Centre_Votes c
            LEFT JOIN locations l ON c.location_id = l.id
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.location_id = ?
            ORDER BY c.name
        `;
        
        const [results] = await db.query(query, [localisationId]);
        console.log(`✅ [${req.requestId}] ${results.length} centres trouvés pour la localisation`);
        
        res.json({
            success: true,
            message: 'Centres de vote récupérés pour la localisation',
            data: results,
            count: results.length,
            localisationId: localisationId,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération par localisation:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les centres de vote par département
router.get('/department/:department', async (req, res) => {
    try {
        const department = req.params.department;
        console.log(`🔍 [${req.requestId}] DÉBUT - Centres de vote pour département: ${department}`);

        const query = `
            SELECT c.*, 
                   l.name as location_name, l.code as location_code,
                   u.name as created_by_name 
            FROM Centre_Votes c
            LEFT JOIN locations l ON c.location_id = l.id
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.department = ?
            ORDER BY c.name
        `;
        
        const [results] = await db.query(query, [department]);
        console.log(`✅ [${req.requestId}] ${results.length} centres trouvés pour le département ${department}`);
        
        res.json({
            success: true,
            message: `Centres de vote récupérés pour le département ${department}`,
            data: results,
            count: results.length,
            department: department,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération par département:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les centres de vote par statut
router.get('/statut/:statut', async (req, res) => {
    try {
        const status = req.params.statut;
        const validStatuses = ['active', 'inactive', 'pending'];
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Centres de vote par statut: ${status}`);
        
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ 
                error: 'Statut invalide. Statuts valides: ' + validStatuses.join(', '),
                requestId: req.requestId
            });
        }

        const query = `
            SELECT c.*, 
                   l.name as location_name, l.code as location_code,
                   u.name as created_by_name 
            FROM Centre_Votes c
            LEFT JOIN locations l ON c.location_id = l.id
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.status = ?
            ORDER BY c.name
        `;
        
        const [results] = await db.query(query, [status]);
        console.log(`✅ [${req.requestId}] ${results.length} centres trouvés avec statut ${status}`);
        
        res.json({
            success: true,
            message: `Centres de vote avec statut ${status} récupérés`,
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

// 📌 Statistiques des centres de vote
router.get('/stats/general', async (req, res) => {
    console.log(`📊 [${req.requestId}] DÉBUT - Statistiques centres de vote`);
    
    try {
        const queries = [
            // Total centres
            'SELECT COUNT(*) as total FROM Centre_Votes',
            // Centres par statut
            'SELECT status, COUNT(*) as count FROM Centre_Votes GROUP BY status',
            // Total stations et électeurs
            'SELECT SUM(total_stations) as total_stations, SUM(registered_voters) as total_voters FROM Centre_Votes',
            // Centres récents (7 derniers jours)
            'SELECT COUNT(*) as recent FROM Centre_Votes WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)'
        ];

        const [totalCentres] = await db.query(queries[0]);
        const [byStatus] = await db.query(queries[1]);
        const [totals] = await db.query(queries[2]);
        const [recent] = await db.query(queries[3]);

        const stats = {
            total_centres: totalCentres[0].total,
            recent_centres: recent[0].recent,
            total_stations: totals[0].total_stations || 0,
            total_voters: totals[0].total_voters || 0,
            by_status: byStatus
        };

        console.log(`✅ [${req.requestId}] Statistiques centres de vote récupérées`);
        res.json({
            success: true,
            message: "Statistiques des centres de vote récupérées avec succès",
            stats: stats,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur statistiques centres:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

module.exports = router;
