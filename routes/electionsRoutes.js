const express = require('express');
const bcrypt = require('bcrypt');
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
🗳️ [${timestamp}] NOUVELLE REQUÊTE ÉLECTIONS - ${req.requestId}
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
✅ [${endTimestamp}] RÉPONSE ÉLECTIONS - ${req.requestId}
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

// 📌 Récupérer toutes les élections
router.get('/recupererTout', async (req, res) => {
    console.log(`🔍 [${req.requestId}] DÉBUT - Récupération de toutes les élections`);
    
    try {
        const startTime = Date.now();
        const query = `
            SELECT 
                e.id, e.designation, e.date, e.country, e.status, e.description,
                e.created_at, e.updated_at,
                creator.name as created_by_name, creator.email as created_by_email
            FROM elections e
            LEFT JOIN users creator ON e.created_by = creator.id
            ORDER BY e.date DESC, e.created_at DESC
        `;
        
        console.log(`📊 [${req.requestId}] Exécution requête SQL - getAllElections`);
        const [results] = await db.query(query);
        const queryTime = Date.now() - startTime;
        
        console.log(`✅ [${req.requestId}] Succès - ${results.length} élections trouvées en ${queryTime}ms`);
        console.log(`📋 [${req.requestId}] Aperçu données:`, {
            total: results.length,
            premieres_elections: results.slice(0, 3).map(e => ({ 
                id: e.id, 
                designation: e.designation, 
                date: e.date,
                status: e.status 
            }))
        });
        
        res.json(results);
    } catch (err) {
        console.error(`❌ [${req.requestId}] ERREUR getAllElections:`, {
            message: err.message,
            code: err.code,
            sqlState: err.sqlState,
            stack: err.stack
        });
        return res.status(500).json({ 
            error: "Erreur interne du serveur.", 
            requestId: req.requestId,
            timestamp: new Date().toISOString()
        });
    }
});

        // 📌 Récupérer une élection par son ID
        router.get('/recuperer/:id', async (req, res) => {
            const electionId = req.params.id;
            console.log(`🔍 [${req.requestId}] DÉBUT - Recherche élection par ID: "${electionId}"`);
            
            try {
                const startTime = Date.now();
                const query = `
                    SELECT 
                        e.id, e.designation, e.date, e.country, e.status, e.description,
                        e.created_at, e.updated_at,
                        creator.name as created_by_name, creator.email as created_by_email
                    FROM elections e
                    LEFT JOIN users creator ON e.created_by = creator.id
                    WHERE e.id = ?
                    LIMIT 1
                `;
                
                console.log(`📊 [${req.requestId}] Exécution requête SQL - getElection par ID`);
                const [results] = await db.query(query, [electionId]);
                const queryTime = Date.now() - startTime;
                
                console.log(`📊 [${req.requestId}] Résultat SQL en ${queryTime}ms:`, {
                    found: results.length > 0,
                    election_preview: results.length > 0 ? {
                        id: results[0].id,
                        designation: results[0].designation,
                        date: results[0].date,
                        status: results[0].status
                    } : null
                });
                
                if (results.length === 0) {
                    console.log(`⚠️ [${req.requestId}] Élection non trouvée pour ID: "${electionId}"`);
                    return res.status(404).json({ 
                        error: "Élection non trouvée",
                        requestId: req.requestId,
                        searchedId: electionId
                    });
                }
                
                const election = results[0];
                console.log(`✅ [${req.requestId}] Élection trouvée: ${election.designation} (${election.date})`);
                res.json(election);
            } catch (err) {
                console.error(`❌ [${req.requestId}] ERREUR getElection:`, {
                    searchedId: electionId,
                    message: err.message,
                    code: err.code,
                    sqlState: err.sqlState,
                    stack: err.stack.split('\n').slice(0, 3)
                });
                res.status(500).json({ 
                    error: "Une erreur interne est survenue.",
                    requestId: req.requestId,
                    searchedId: electionId
                });
            }
        });

// 📌 Créer une nouvelle élection
router.post('/creer', async (req, res) => {
    const { designation, date, country = 'Gabon', status = 'programmée', description, created_by } = req.body;
    console.log(`🗳️ [${req.requestId}] DÉBUT - Création nouvelle élection: ${designation}`);
    
    // Validation des champs obligatoires
    if (!designation || !date) {
        console.log(`❌ [${req.requestId}] CRÉATION ÉCHEC - Champs obligatoires manquants`);
        return res.status(400).json({ 
            error: "Les champs designation et date sont requis.",
            requestId: req.requestId
        });
    }

    // Validation du type de désignation
    const validDesignations = ['Présidentielle', 'Législatives', 'Locales', 'Référendum'];
    if (!validDesignations.includes(designation)) {
        console.log(`❌ [${req.requestId}] CRÉATION ÉCHEC - Désignation invalide: ${designation}`);
        return res.status(400).json({ 
            error: "Désignation invalide. Types valides: " + validDesignations.join(', '),
            requestId: req.requestId
        });
    }

    // Validation du statut
    const validStatus = ['programmée', 'en_cours', 'terminée', 'annulée'];
    if (!validStatus.includes(status)) {
        console.log(`❌ [${req.requestId}] CRÉATION ÉCHEC - Statut invalide: ${status}`);
        return res.status(400).json({ 
            error: "Statut invalide. Statuts valides: " + validStatus.join(', '),
            requestId: req.requestId
        });
    }

    try {
        // Vérifier que l'utilisateur créateur existe si fourni
        if (created_by) {
            console.log(`📊 [${req.requestId}] Vérification existence créateur: ${created_by}`);
            const [userExists] = await db.query('SELECT id, name FROM users WHERE id = ?', [created_by]);
            if (userExists.length === 0) {
                console.log(`❌ [${req.requestId}] Créateur non trouvé: ${created_by}`);
                return res.status(400).json({ 
                    error: "L'utilisateur créateur spécifié n'existe pas",
                    requestId: req.requestId
                });
            }
        }

        const electionId = generateCustomId();
        
        const query = `
            INSERT INTO elections (id, designation, date, country, status, description, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `;
        const values = [electionId, designation, date, country, status, description || null, created_by || null];
        
        console.log(`📝 [${req.requestId}] Valeurs pour l'insertion:`, {
            electionId, designation, date, country, status, description, created_by
        });

        const [result] = await db.query(query, values);
        console.log(`✅ [${req.requestId}] Élection créée avec succès:`, result);
        
        res.status(201).json({ 
            message: "Élection créée avec succès", 
            id: electionId,
            election: { 
                id: electionId, 
                designation, 
                date, 
                country, 
                status, 
                description 
            },
            requestId: req.requestId
        });
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR création élection:`, {
            designation: designation,
            message: error.message,
            code: error.code,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ 
                error: "Une élection avec ces caractéristiques existe déjà",
                requestId: req.requestId
            });
        } else {
            res.status(500).json({ 
                error: "Erreur interne du serveur.",
                requestId: req.requestId
            });
        }
    }
});

// 📌 Mettre à jour une élection
router.patch('/mettre-a-jour/:id', async (req, res) => {
    const electionId = req.params.id;
    const fields = req.body;
    console.log(`🔄 [${req.requestId}] DÉBUT - Mise à jour élection: ${electionId}`);
    console.log(`📝 [${req.requestId}] Champs à modifier:`, fields);
    
    if (Object.keys(fields).length === 0) {
        console.log(`❌ [${req.requestId}] Aucun champ à mettre à jour`);
        return res.status(400).json({ 
            error: "Aucune donnée à mettre à jour.", 
            requestId: req.requestId
        });
    }

    // Champs autorisés à la modification
    const allowedFields = ['designation', 'date', 'country', 'status', 'description'];
    const updateFields = {};
    
    // Filtrer les champs autorisés
    Object.keys(fields).forEach(key => {
        if (allowedFields.includes(key)) {
            updateFields[key] = fields[key];
        }
    });

    if (Object.keys(updateFields).length === 0) {
        return res.status(400).json({ 
            error: "Aucun champ valide à mettre à jour.",
            requestId: req.requestId
        });
    }

    // Validations
    if (updateFields.designation) {
        const validDesignations = ['Présidentielle', 'Législatives', 'Locales', 'Référendum'];
        if (!validDesignations.includes(updateFields.designation)) {
            return res.status(400).json({ 
                error: "Désignation invalide. Types valides: " + validDesignations.join(', '),
                requestId: req.requestId
            });
        }
    }

    if (updateFields.status) {
        const validStatus = ['programmée', 'en_cours', 'terminée', 'annulée'];
        if (!validStatus.includes(updateFields.status)) {
            return res.status(400).json({ 
                error: "Statut invalide. Statuts valides: " + validStatus.join(', '),
                requestId: req.requestId
            });
        }
    }

    try {
        // Vérifier si l'élection existe
        const [existingElection] = await db.query('SELECT id, designation, status FROM elections WHERE id = ?', [electionId]);
        if (existingElection.length === 0) {
            console.log(`❌ [${req.requestId}] Élection non trouvée: ${electionId}`);
            return res.status(404).json({ 
                error: "Élection non trouvée.", 
                requestId: req.requestId
            });
        }

        console.log(`📊 [${req.requestId}] Élection existante:`, existingElection[0]);

        // Construire la requête de mise à jour
        const setClause = Object.keys(updateFields).map(key => `${key} = ?`).join(', ');
        const values = Object.values(updateFields);
        values.push(electionId);
        
        const query = `UPDATE elections SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
        console.log(`📝 [${req.requestId}] Requête SQL:`, query);
        console.log(`📝 [${req.requestId}] Valeurs:`, values);
        
        const [result] = await db.query(query, values);
        console.log(`✅ [${req.requestId}] Résultat SQL:`, result);
        
        if (result.affectedRows === 0) {
            console.log(`❌ [${req.requestId}] Élection non trouvée pour l'ID: ${electionId}`);
            return res.status(404).json({ 
                error: "Élection non trouvée.", 
                requestId: req.requestId
            });
        }
        
        console.log(`✅ [${req.requestId}] Élection mise à jour avec succès`);
        res.json({ 
            message: "Élection mise à jour avec succès.",
            updated_fields: updateFields,
            requestId: req.requestId
        });
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR mise à jour élection:`, {
            electionId: electionId,
            message: error.message,
            code: error.code,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Supprimer une élection
router.delete('/supprimer/:id', async (req, res) => {
    const electionId = req.params.id;
    console.log(`🗑️ [${req.requestId}] DÉBUT - Suppression élection: ${electionId}`);

    try {
        // Vérifier si l'élection existe
        const [existingElection] = await db.query('SELECT id, designation, status FROM elections WHERE id = ?', [electionId]);
        if (existingElection.length === 0) {
            console.log(`❌ [${req.requestId}] Élection non trouvée: ${electionId}`);
            return res.status(404).json({ 
                error: "Élection non trouvée.", 
                requestId: req.requestId
            });
        }

        const election = existingElection[0];
        console.log(`📊 [${req.requestId}] Élection à supprimer:`, election);

        // Vérification de sécurité - ne pas supprimer les élections en cours ou terminées
        if (election.status === 'en_cours') {
            console.log(`⚠️ [${req.requestId}] Tentative suppression élection en cours`);
            return res.status(400).json({ 
                error: "Impossible de supprimer une élection en cours",
                requestId: req.requestId
            });
        }

        const [result] = await db.query('DELETE FROM elections WHERE id = ?', [electionId]);
        
        if (result.affectedRows === 0) {
            console.log(`❌ [${req.requestId}] Élection non trouvée pour suppression`);
            return res.status(404).json({ 
                error: "Élection non trouvée.", 
                requestId: req.requestId
            });
        }

        console.log(`✅ [${req.requestId}] Élection supprimée avec succès: ${election.designation}`);
        res.json({ 
            message: "Élection supprimée avec succès.",
            deleted_election: {
                id: election.id,
                designation: election.designation,
                status: election.status
            },
            requestId: req.requestId
        });
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR suppression élection:`, {
            electionId: electionId,
            message: error.message,
            code: error.code,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les élections par statut
router.get('/status/:status', async (req, res) => {
    const status = req.params.status;
    console.log(`📊 [${req.requestId}] DÉBUT - Récupération élections par statut: ${status}`);
    
    const validStatus = ['programmée', 'en_cours', 'terminée', 'annulée'];
    if (!validStatus.includes(status)) {
        console.log(`❌ [${req.requestId}] Statut invalide: ${status}`);
        return res.status(400).json({ 
            error: "Statut invalide. Statuts valides: " + validStatus.join(', '),
            requestId: req.requestId
        });
    }

    try {
        const startTime = Date.now();
        const query = `
            SELECT 
                e.id, e.designation, e.date, e.country, e.status, e.description,
                e.created_at, e.updated_at,
                creator.name as created_by_name
            FROM elections e
            LEFT JOIN users creator ON e.created_by = creator.id
            WHERE e.status = ?
            ORDER BY e.date ASC, e.created_at DESC
        `;
        
        const [results] = await db.query(query, [status]);
        const queryTime = Date.now() - startTime;
        
        console.log(`✅ [${req.requestId}] ${results.length} élections trouvées avec statut ${status} en ${queryTime}ms`);
        
        res.json({
            status: status,
            count: results.length,
            elections: results,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] ERREUR récupération par statut:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les élections par type (désignation)
router.get('/type/:designation', async (req, res) => {
    const designation = req.params.designation;
    console.log(`📊 [${req.requestId}] DÉBUT - Récupération élections par type: ${designation}`);
    
    const validDesignations = ['Présidentielle', 'Législatives', 'Locales', 'Référendum'];
    if (!validDesignations.includes(designation)) {
        console.log(`❌ [${req.requestId}] Désignation invalide: ${designation}`);
        return res.status(400).json({ 
            error: "Désignation invalide. Types valides: " + validDesignations.join(', '),
            requestId: req.requestId
        });
    }

    try {
        const startTime = Date.now();
        const query = `
            SELECT 
                e.id, e.designation, e.date, e.country, e.status, e.description,
                e.created_at, e.updated_at,
                creator.name as created_by_name
            FROM elections e
            LEFT JOIN users creator ON e.created_by = creator.id
            WHERE e.designation = ?
            ORDER BY e.date DESC
        `;
        
        const [results] = await db.query(query, [designation]);
        const queryTime = Date.now() - startTime;
        
        console.log(`✅ [${req.requestId}] ${results.length} élections ${designation} trouvées en ${queryTime}ms`);
        
        res.json({
            designation: designation,
            count: results.length,
            elections: results,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] ERREUR récupération par désignation:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

// 📌 Statistiques des élections
router.get('/stats/overview', async (req, res) => {
    console.log(`📊 [${req.requestId}] DÉBUT - Récupération statistiques élections`);
    
    try {
        const queries = [
            'SELECT COUNT(*) as total FROM elections',
            'SELECT status, COUNT(*) as count FROM elections GROUP BY status',
            'SELECT designation, COUNT(*) as count FROM elections GROUP BY designation',
            'SELECT COUNT(*) as upcoming FROM elections WHERE date > CURDATE() AND status = "programmée"',
            'SELECT COUNT(*) as current FROM elections WHERE status = "en_cours"'
        ];

        const [total] = await db.query(queries[0]);
        const [byStatus] = await db.query(queries[1]);
        const [byDesignation] = await db.query(queries[2]);
        const [upcoming] = await db.query(queries[3]);
        const [current] = await db.query(queries[4]);

        const stats = {
            total_elections: total[0].total,
            upcoming_elections: upcoming[0].upcoming,
            current_elections: current[0].current,
            by_status: byStatus,
            by_designation: byDesignation
        };

        console.log(`✅ [${req.requestId}] Statistiques récupérées:`, {
            total: stats.total_elections,
            upcoming: stats.upcoming_elections,
            current: stats.current_elections
        });

        res.json({ 
            stats: stats,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] ERREUR statistiques:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});


module.exports = router;
