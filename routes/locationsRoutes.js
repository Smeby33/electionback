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
🌍 [${timestamp}] NOUVELLE REQUÊTE LOCATIONS - ${req.requestId}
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
✅ [${endTimestamp}] RÉPONSE LOCATIONS - ${req.requestId}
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
// 📌 ROUTES DE GESTION DES LOCATIONS
// ========================================

// 📌 Créer une nouvelle location
router.post('/creer', async (req, res) => {
    try {
        const { code, name, type, parent_id } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Création d'une nouvelle location`);
        console.log(`📥 [${req.requestId}] Données reçues:`, { code, name, type, parent_id });
        
        // Validation des champs requis
        if (!code || !name || !type) {
            console.log(`❌ [${req.requestId}] Champs requis manquants`);
            return res.status(400).json({ 
                error: 'Les champs code, name et type sont requis',
                requestId: req.requestId
            });
        }

        // Validation du type
        const validTypes = ['country', 'province', 'region', 'department', 'centre'];
        if (!validTypes.includes(type)) {
            console.log(`❌ [${req.requestId}] Type de location invalide: ${type}`);
            return res.status(400).json({ 
                error: `Type de location invalide. Types valides: ${validTypes.join(', ')}`,
                requestId: req.requestId
            });
        }

        // Vérifier l'unicité du code
        const [existingLocation] = await db.query('SELECT id FROM locations WHERE code = ?', [code]);
        if (existingLocation.length > 0) {
            console.log(`❌ [${req.requestId}] Code de location déjà existant: ${code}`);
            return res.status(409).json({ 
                error: 'Ce code de location existe déjà',
                requestId: req.requestId
            });
        }

        // Vérifier que la location parent existe si fournie
        let parentData = null;
        if (parent_id) {
            const [parentLocation] = await db.query('SELECT id, name, type FROM locations WHERE id = ?', [parent_id]);
            if (parentLocation.length === 0) {
                console.log(`❌ [${req.requestId}] Location parent non trouvée: ${parent_id}`);
                return res.status(404).json({ 
                    error: 'Location parent non trouvée',
                    requestId: req.requestId
                });
            }
            parentData = parentLocation[0];
            console.log(`✅ [${req.requestId}] Location parent validée: ${parentData.type}`);
        }

        // Générer un ID unique
        const locationId = generateCustomId();

        // Insérer la nouvelle location
        const insertQuery = `
            INSERT INTO locations (id, code, name, type, parent_id, status) 
            VALUES (?, ?, ?, ?, ?, 'active')
        `;
        
        const insertParams = [locationId, code, name, type, parent_id || null];
        
        console.log(`📝 [${req.requestId}] Insertion location:`, {
            id: locationId,
            code,
            name,
            type,
            parent_id: parent_id || null
        });

        await db.query(insertQuery, insertParams);
        
        console.log(`✅ [${req.requestId}] Location créée avec succès: ${locationId}`);
        
        // Récupérer la location créée avec les infos du parent
        const selectQuery = `
            SELECT l.*, p.name as parent_name, p.type as parent_type
            FROM locations l
            LEFT JOIN locations p ON l.parent_id = p.id
            WHERE l.id = ?
        `;
        const [locationDetails] = await db.query(selectQuery, [locationId]);
        const locationWithDetails = locationDetails[0];
        
        res.status(201).json({
            message: 'Location créée avec succès',
            id: locationId,
            location: {
                id: locationWithDetails.id,
                code: locationWithDetails.code,
                name: locationWithDetails.name,
                type: locationWithDetails.type,
                parent_id: locationWithDetails.parent_id,
                parent_name: locationWithDetails.parent_name || null,
                parent_type: locationWithDetails.parent_type || null,
                status: locationWithDetails.status,
                created_at: locationWithDetails.created_at,
                updated_at: locationWithDetails.updated_at
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR création location:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la création de la location',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer toutes les locations
router.get('/recuperer-tout', async (req, res) => {
    try {
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération de toutes les locations`);
        
        const query = `
            SELECT 
                l.id, l.code, l.name, l.type, l.parent_id, l.status, l.created_at, l.updated_at,
                parent.name as parent_name, parent.code as parent_code
            FROM locations l
            LEFT JOIN locations parent ON l.parent_id = parent.id
            WHERE l.status = 'active'
            ORDER BY l.type, l.name
        `;
        
        const [results] = await db.query(query);
        console.log(`✅ [${req.requestId}] Récupération de ${results.length} locations réussie`);
        
        res.json({
            success: true,
            message: 'Locations récupérées avec succès',
            data: results,
            count: results.length,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur récupération locations:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer une location par ID
router.get('/recuperer/:id', async (req, res) => {
    const locationId = req.params.id;
    console.log(`🔍 [${req.requestId}] DÉBUT - Récupération location ID: ${locationId}`);

    try {
        const query = `
            SELECT 
                l.id, l.code, l.name, l.type, l.parent_id, l.status, l.created_at, l.updated_at,
                parent.name as parent_name, parent.code as parent_code
            FROM locations l
            LEFT JOIN locations parent ON l.parent_id = parent.id
            WHERE l.id = ?
            LIMIT 1
        `;
        
        const [results] = await db.query(query, [locationId]);
        
        if (results.length === 0) {
            console.log(`❌ [${req.requestId}] Location non trouvée: ${locationId}`);
            return res.status(404).json({ 
                error: "Location non trouvée",
                requestId: req.requestId
            });
        }

        console.log(`✅ [${req.requestId}] Location trouvée: ${results[0].name}`);
        res.json({
            success: true,
            message: 'Location récupérée avec succès',
            data: results[0],
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur récupération location:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les locations par type
router.get('/type/:type', async (req, res) => {
    const type = req.params.type;
    const validTypes = ['country', 'province', 'region', 'department', 'centre'];
    
    console.log(`🔍 [${req.requestId}] DÉBUT - Récupération locations type: ${type}`);
    
    if (!validTypes.includes(type)) {
        console.log(`❌ [${req.requestId}] Type de location invalide: ${type}`);
        return res.status(400).json({ 
            error: "Type de location invalide",
            validTypes: validTypes,
            requestId: req.requestId
        });
    }

    try {
        const query = `
            SELECT 
                l.id, l.code, l.name, l.type, l.parent_id, l.status,
                parent.name as parent_name, parent.code as parent_code
            FROM locations l
            LEFT JOIN locations parent ON l.parent_id = parent.id
            WHERE l.type = ? AND l.status = 'active'
            ORDER BY l.name
        `;
        
        const [results] = await db.query(query, [type]);
        console.log(`✅ [${req.requestId}] Récupération ${results.length} locations de type ${type} réussie`);
        
        res.json({
            success: true,
            message: `Locations de type ${type} récupérées avec succès`,
            data: results,
            count: results.length,
            type: type,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur récupération locations par type:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les enfants d'une location parent
router.get('/:parentId/enfants', async (req, res) => {
    const parentId = req.params.parentId;
    console.log(`🔍 [${req.requestId}] DÉBUT - Récupération enfants de: ${parentId}`);

    try {
        const query = `
            SELECT l.id, l.code, l.name, l.type, l.parent_id, l.status
            FROM locations l
            WHERE l.parent_id = ? AND l.status = 'active'
            ORDER BY l.name
        `;
        
        const [results] = await db.query(query, [parentId]);
        console.log(`✅ [${req.requestId}] Récupération ${results.length} enfants de ${parentId} réussie`);
        
        res.json({
            success: true,
            message: `Enfants de la location récupérés avec succès`,
            data: results,
            count: results.length,
            parentId: parentId,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur récupération enfants:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les provinces du Gabon
router.get('/gabon/provinces', async (req, res) => {
    console.log(`🇬🇦 [${req.requestId}] DÉBUT - Récupération provinces du Gabon`);
    
    try {
        const query = `
            SELECT l.id, l.code, l.name, l.type, l.parent_id, l.status
            FROM locations l
            JOIN locations parent ON l.parent_id = parent.id
            WHERE l.type = 'province' 
            AND parent.code = 'GAB' 
            AND l.status = 'active'
            ORDER BY l.name
        `;
        
        const [results] = await db.query(query);
        console.log(`✅ [${req.requestId}] Récupération ${results.length} provinces du Gabon réussie`);
        
        res.json({
            success: true,
            message: "Provinces du Gabon récupérées avec succès",
            data: results,
            count: results.length,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur récupération provinces Gabon:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Modifier une location
router.patch('/modifier/:id', async (req, res) => {
    const locationId = req.params.id;
    const { code, name, type, parent_id, status } = req.body;
    
    console.log(`🔄 [${req.requestId}] DÉBUT - Modification location: ${locationId}`);
    console.log(`📥 [${req.requestId}] Données à modifier:`, { code, name, type, parent_id, status });
    
    try {
        // Vérifier que la location existe
        const [existingLocation] = await db.query('SELECT * FROM locations WHERE id = ?', [locationId]);
        if (existingLocation.length === 0) {
            console.log(`❌ [${req.requestId}] Location non trouvée: ${locationId}`);
            return res.status(404).json({ 
                error: 'Location non trouvée',
                requestId: req.requestId
            });
        }

        const currentLocation = existingLocation[0];
        console.log(`✅ [${req.requestId}] Location trouvée: ${currentLocation.name}`);

        // Construire les champs à mettre à jour
        const updateFields = [];
        const updateValues = [];

        if (code && code !== currentLocation.code) {
            // Vérifier l'unicité du nouveau code
            const [codeExists] = await db.query('SELECT id FROM locations WHERE code = ? AND id != ?', [code, locationId]);
            if (codeExists.length > 0) {
                console.log(`❌ [${req.requestId}] Code déjà existant: ${code}`);
                return res.status(409).json({ 
                    error: 'Ce code de location existe déjà',
                    requestId: req.requestId
                });
            }
            updateFields.push('code = ?');
            updateValues.push(code);
        }

        if (name && name !== currentLocation.name) {
            updateFields.push('name = ?');
            updateValues.push(name);
        }

        if (type && type !== currentLocation.type) {
            const validTypes = ['country', 'province', 'region', 'department', 'centre'];
            if (!validTypes.includes(type)) {
                console.log(`❌ [${req.requestId}] Type invalide: ${type}`);
                return res.status(400).json({ 
                    error: `Type de location invalide. Types valides: ${validTypes.join(', ')}`,
                    requestId: req.requestId
                });
            }
            updateFields.push('type = ?');
            updateValues.push(type);
        }

        if (parent_id !== undefined && parent_id !== currentLocation.parent_id) {
            if (parent_id) {
                // Vérifier que le parent existe
                const [parentExists] = await db.query('SELECT id FROM locations WHERE id = ?', [parent_id]);
                if (parentExists.length === 0) {
                    console.log(`❌ [${req.requestId}] Parent inexistant: ${parent_id}`);
                    return res.status(404).json({ 
                        error: 'Location parent non trouvée',
                        requestId: req.requestId
                    });
                }
                
                // Vérifier qu'on ne crée pas une boucle (parent ne peut pas être enfant)
                if (parent_id === locationId) {
                    console.log(`❌ [${req.requestId}] Boucle détectée: ${parent_id}`);
                    return res.status(400).json({ 
                        error: 'Une location ne peut pas être son propre parent',
                        requestId: req.requestId
                    });
                }
            }
            updateFields.push('parent_id = ?');
            updateValues.push(parent_id || null);
        }

        if (status && status !== currentLocation.status) {
            const validStatuses = ['active', 'inactive'];
            if (!validStatuses.includes(status)) {
                console.log(`❌ [${req.requestId}] Statut invalide: ${status}`);
                return res.status(400).json({ 
                    error: `Statut invalide. Statuts valides: ${validStatuses.join(', ')}`,
                    requestId: req.requestId
                });
            }
            updateFields.push('status = ?');
            updateValues.push(status);
        }

        if (updateFields.length === 0) {
            console.log(`⚠️ [${req.requestId}] Aucun champ à modifier`);
            return res.status(400).json({ 
                error: 'Aucun champ à modifier',
                requestId: req.requestId
            });
        }

        // Effectuer la mise à jour
        updateFields.push('updated_at = CURRENT_TIMESTAMP');
        updateValues.push(locationId);
        
        const updateQuery = `UPDATE locations SET ${updateFields.join(', ')} WHERE id = ?`;
        
        console.log(`📝 [${req.requestId}] Requête UPDATE:`, updateQuery);
        console.log(`📝 [${req.requestId}] Valeurs:`, updateValues);

        await db.query(updateQuery, updateValues);
        
        // Récupérer la location mise à jour
        const selectQuery = `
            SELECT l.*, p.name as parent_name, p.type as parent_type
            FROM locations l
            LEFT JOIN locations p ON l.parent_id = p.id
            WHERE l.id = ?
        `;
        const [updatedLocation] = await db.query(selectQuery, [locationId]);

        console.log(`✅ [${req.requestId}] Location modifiée avec succès: ${locationId}`);
        
        res.json({
            success: true,
            message: 'Location modifiée avec succès',
            location: updatedLocation[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR modification location:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la modification',
            requestId: req.requestId
        });
    }
});

// 📌 Supprimer une location (soft delete)
router.delete('/supprimer/:id', async (req, res) => {
    const locationId = req.params.id;
    console.log(`🗑️ [${req.requestId}] DÉBUT - Suppression location: ${locationId}`);
    
    try {
        // Vérifier que la location existe
        const [existingLocation] = await db.query('SELECT * FROM locations WHERE id = ?', [locationId]);
        if (existingLocation.length === 0) {
            console.log(`❌ [${req.requestId}] Location non trouvée: ${locationId}`);
            return res.status(404).json({ 
                error: 'Location non trouvée',
                requestId: req.requestId
            });
        }

        const currentLocation = existingLocation[0];
        console.log(`✅ [${req.requestId}] Location trouvée: ${currentLocation.name}`);

        // Vérifier s'il y a des locations enfants
        const [childrenCount] = await db.query('SELECT COUNT(*) as count FROM locations WHERE parent_id = ? AND status = "active"', [locationId]);
        if (childrenCount[0].count > 0) {
            console.log(`❌ [${req.requestId}] Location a ${childrenCount[0].count} enfants`);
            return res.status(409).json({ 
                error: `Cette location ne peut pas être supprimée car elle a ${childrenCount[0].count} location(s) enfant(s)`,
                childrenCount: childrenCount[0].count,
                requestId: req.requestId
            });
        }

        // Vérifier s'il y a des utilisateurs liés à cette location
        const [usersCount] = await db.query('SELECT COUNT(*) as count FROM users WHERE location_id = ? AND status = "active"', [locationId]);
        if (usersCount[0].count > 0) {
            console.log(`❌ [${req.requestId}] Location a ${usersCount[0].count} utilisateurs`);
            return res.status(409).json({ 
                error: `Cette location ne peut pas être supprimée car ${usersCount[0].count} utilisateur(s) y sont rattaché(s)`,
                usersCount: usersCount[0].count,
                requestId: req.requestId
            });
        }

        // Soft delete - marquer comme inactive
        const updateQuery = 'UPDATE locations SET status = "inactive", updated_at = CURRENT_TIMESTAMP WHERE id = ?';
        const [result] = await db.query(updateQuery, [locationId]);
        
        if (result.affectedRows === 0) {
            console.log(`❌ [${req.requestId}] Aucune ligne affectée`);
            return res.status(404).json({ 
                error: 'Location non trouvée',
                requestId: req.requestId
            });
        }

        console.log(`✅ [${req.requestId}] Location supprimée (soft delete): ${locationId}`);
        
        res.json({
            success: true,
            message: 'Location supprimée avec succès',
            deletedLocation: {
                id: locationId,
                name: currentLocation.name,
                code: currentLocation.code
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR suppression location:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la suppression',
            requestId: req.requestId
        });
    }
});

// 📌 Réactiver une location supprimée
router.patch('/reactiver/:id', async (req, res) => {
    const locationId = req.params.id;
    console.log(`🔄 [${req.requestId}] DÉBUT - Réactivation location: ${locationId}`);
    
    try {
        // Vérifier que la location existe et est inactive
        const [existingLocation] = await db.query('SELECT * FROM locations WHERE id = ?', [locationId]);
        if (existingLocation.length === 0) {
            console.log(`❌ [${req.requestId}] Location non trouvée: ${locationId}`);
            return res.status(404).json({ 
                error: 'Location non trouvée',
                requestId: req.requestId
            });
        }

        const currentLocation = existingLocation[0];
        if (currentLocation.status === 'active') {
            console.log(`⚠️ [${req.requestId}] Location déjà active: ${locationId}`);
            return res.status(400).json({ 
                error: 'Cette location est déjà active',
                requestId: req.requestId
            });
        }

        // Réactiver la location
        const updateQuery = 'UPDATE locations SET status = "active", updated_at = CURRENT_TIMESTAMP WHERE id = ?';
        const [result] = await db.query(updateQuery, [locationId]);
        
        if (result.affectedRows === 0) {
            console.log(`❌ [${req.requestId}] Aucune ligne affectée`);
            return res.status(404).json({ 
                error: 'Location non trouvée',
                requestId: req.requestId
            });
        }

        console.log(`✅ [${req.requestId}] Location réactivée: ${locationId}`);
        
        res.json({
            success: true,
            message: 'Location réactivée avec succès',
            reactivatedLocation: {
                id: locationId,
                name: currentLocation.name,
                code: currentLocation.code
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR réactivation location:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la réactivation',
            requestId: req.requestId
        });
    }
});

// 📌 Statistiques des locations
router.get('/stats/general', async (req, res) => {
    console.log(`📊 [${req.requestId}] DÉBUT - Statistiques locations`);
    
    try {
        const queries = [
            // Total locations actives
            'SELECT COUNT(*) as total_active FROM locations WHERE status = "active"',
            // Locations par type
            'SELECT type, COUNT(*) as count FROM locations WHERE status = "active" GROUP BY type',
            // Locations par statut
            'SELECT status, COUNT(*) as count FROM locations GROUP BY status',
            // Locations récentes (dernières 7 jours)
            'SELECT COUNT(*) as recent FROM locations WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)'
        ];

        const [totalActive] = await db.query(queries[0]);
        const [byType] = await db.query(queries[1]);
        const [byStatus] = await db.query(queries[2]);
        const [recent] = await db.query(queries[3]);

        const stats = {
            total_active: totalActive[0].total_active,
            recent_locations: recent[0].recent,
            by_type: byType,
            by_status: byStatus
        };

        console.log(`✅ [${req.requestId}] Statistiques locations récupérées`);
        res.json({
            success: true,
            message: "Statistiques des locations récupérées avec succès",
            stats: stats,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur statistiques locations:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Recherche de locations
router.get('/rechercher', async (req, res) => {
    const { q, type, parent_id } = req.query;
    console.log(`🔍 [${req.requestId}] DÉBUT - Recherche locations:`, { q, type, parent_id });
    
    if (!q || q.trim().length < 2) {
        return res.status(400).json({ 
            error: 'Le terme de recherche doit contenir au moins 2 caractères',
            requestId: req.requestId
        });
    }

    try {
        let query = `
            SELECT 
                l.id, l.code, l.name, l.type, l.parent_id, l.status,
                parent.name as parent_name, parent.code as parent_code
            FROM locations l
            LEFT JOIN locations parent ON l.parent_id = parent.id
            WHERE l.status = 'active'
            AND (l.name LIKE ? OR l.code LIKE ?)
        `;
        
        const queryParams = [`%${q}%`, `%${q}%`];

        if (type) {
            const validTypes = ['country', 'province', 'region', 'department', 'centre'];
            if (validTypes.includes(type)) {
                query += ' AND l.type = ?';
                queryParams.push(type);
            }
        }

        if (parent_id) {
            query += ' AND l.parent_id = ?';
            queryParams.push(parent_id);
        }

        query += ' ORDER BY l.name LIMIT 50';
        
        const [results] = await db.query(query, queryParams);
        console.log(`✅ [${req.requestId}] Recherche terminée: ${results.length} résultats`);
        
        res.json({
            success: true,
            message: `Recherche terminée avec ${results.length} résultat(s)`,
            data: results,
            count: results.length,
            searchTerm: q,
            filters: { type, parent_id },
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur recherche locations:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

module.exports = router;
