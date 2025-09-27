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
🏛️ [${timestamp}] NOUVELLE REQUÊTE COMMISSIONS - ${req.requestId}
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
✅ [${endTimestamp}] RÉPONSE COMMISSIONS - ${req.requestId}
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
// 📌 ROUTES CRUD COMMISSIONS
// ========================================

// 📌 Créer une nouvelle commission
router.post('/creer', async (req, res) => {
    try {
        const { 
            name, 
            type, 
            location, 
            created_by 
        } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Création d'une nouvelle commission`);
        console.log(`📥 [${req.requestId}] Données reçues:`, { 
            name, type, location, created_by 
        });
        
        // Validation des champs obligatoires
        if (!name || !type || !location) {
            console.log(`❌ [${req.requestId}] Champs obligatoires manquants`);
            return res.status(400).json({ 
                error: 'Les champs name, type et location sont requis',
                requestId: req.requestId
            });
        }

        // Validation du type de commission
        const validTypes = ['centrale', 'regionale', 'departementale', 'locale', 'communication-media', 'finance-administration', 'mobilisation-propagande', 'logistique-transport', 'election-ops-vote'];
        if (!validTypes.includes(type)) {
            return res.status(400).json({ 
                error: 'Type de commission invalide. Types valides: ' + validTypes.join(', '),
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

        // Générer un ID unique
        const commissionId = generateCustomId();

        // Insérer la nouvelle commission
        const insertQuery = `
            INSERT INTO commissions (
                id, name, type, location, status, created_by
            ) 
            VALUES (?, ?, ?, ?, 'pending', ?)
        `;
        
        const insertParams = [
            commissionId, name, type, location, created_by || null
        ];
        
        console.log(`📝 [${req.requestId}] Insertion commission:`, {
            id: commissionId, name, type, location
        });

        await db.query(insertQuery, insertParams);
        
        // Récupérer la commission créée avec les informations du créateur
        const selectQuery = `
            SELECT c.*, u.name as created_by_name
            FROM commissions c
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.id = ?
        `;
        const [commissionDetails] = await db.query(selectQuery, [commissionId]);

        console.log(`✅ [${req.requestId}] Commission créée avec succès: ${name} (${commissionId})`);
        
        res.status(201).json({
            success: true,
            message: 'Commission créée avec succès',
            id: commissionId,
            commission: commissionDetails[0],
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR création commission:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la création de la commission',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer toutes les commissions
router.get('/recuperer-tout', async (req, res) => {
    try {
        const { type, status, location, limit } = req.query;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération de toutes les commissions`);
        console.log(`📥 [${req.requestId}] Filtres:`, { type, status, location, limit });
        
        let query = `
            SELECT c.*, 
                   u.name as created_by_name,
                   (SELECT COUNT(*) FROM commission_members cm WHERE cm.commission_id = c.id) as member_count
            FROM commissions c
            LEFT JOIN users u ON c.created_by = u.id
            WHERE 1=1
        `;
        const queryParams = [];

        if (type) {
            query += ' AND c.type = ?';
            queryParams.push(type);
        }
        
        if (status) {
            query += ' AND c.status = ?';
            queryParams.push(status);
        }

        if (location) {
            query += ' AND c.location LIKE ?';
            queryParams.push(`%${location}%`);
        }

        query += ' ORDER BY c.created_at DESC';

        if (limit && !isNaN(parseInt(limit))) {
            query += ' LIMIT ?';
            queryParams.push(parseInt(limit));
        }

        const [results] = await db.query(query, queryParams);
        console.log(`✅ [${req.requestId}] ${results.length} commissions récupérées`);
        
        res.json({
            success: true,
            message: 'Commissions récupérées avec succès',
            data: results,
            count: results.length,
            filters: { type, status, location, limit },
            requestId: req.requestId
        });
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération commissions:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});


// 📌 Modification partielle d'une commission (PATCH)
router.patch('/modifier/:id', async (req, res) => {
    try {
        const commissionId = req.params.id;
        const { name, type, location, status } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Modification partielle commission ID: ${commissionId}`);
        console.log(`📥 [${req.requestId}] Données à modifier:`, { name, type, location, status });
        
        // Vérifier que la commission existe
        const [commissionExists] = await db.query('SELECT * FROM commissions WHERE id = ?', [commissionId]);
        if (commissionExists.length === 0) {
            console.log(`❌ [${req.requestId}] Commission non trouvée: ${commissionId}`);
            return res.status(404).json({ 
                error: 'Commission non trouvée',
                requestId: req.requestId
            });
        }

        const originalCommission = commissionExists[0];

        // Validation du type si fourni
        if (type !== undefined) {
            const validTypes = ['centrale', 'regionale', 'departementale', 'locale', 'communication-media', 'finance-administration', 'mobilisation-propagande', 'logistique-transport', 'election-ops-vote'];
            if (!validTypes.includes(type)) {
                return res.status(400).json({ 
                    error: 'Type de commission invalide. Types valides: ' + validTypes.join(', '),
                    requestId: req.requestId
                });
            }
        }

        // Validation du status si fourni
        if (status !== undefined) {
            const validStatus = ['pending', 'active', 'inactive', 'dissolved'];
            if (!validStatus.includes(status)) {
                return res.status(400).json({ 
                    error: 'Status invalide. Status valides: ' + validStatus.join(', '),
                    requestId: req.requestId
                });
            }
        }

        // Construire la requête de mise à jour dynamiquement
        const updates = [];
        const params = [];
        const changes = {};
        
        if (name !== undefined && name !== originalCommission.name) {
            updates.push('name = ?');
            params.push(name);
            changes.name = { from: originalCommission.name, to: name };
        }
        
        if (type !== undefined && type !== originalCommission.type) {
            updates.push('type = ?');
            params.push(type);
            changes.type = { from: originalCommission.type, to: type };
        }
        
        if (location !== undefined && location !== originalCommission.location) {
            updates.push('location = ?');
            params.push(location);
            changes.location = { from: originalCommission.location, to: location };
        }
        
        if (status !== undefined && status !== originalCommission.status) {
            updates.push('status = ?');
            params.push(status);
            changes.status = { from: originalCommission.status, to: status };
        }

        if (updates.length === 0) {
            console.log(`⚠️ [${req.requestId}] Aucune modification nécessaire`);
            return res.json({
                success: true,
                message: 'Aucune modification nécessaire - Commission inchangée',
                data: originalCommission,
                changes: {},
                requestId: req.requestId
            });
        }

        // Ajouter updated_at et l'ID pour la clause WHERE
        updates.push('updated_at = CURRENT_TIMESTAMP');
        params.push(commissionId);

        const updateQuery = `UPDATE commissions SET ${updates.join(', ')} WHERE id = ?`;
        
        console.log(`📝 [${req.requestId}] Mise à jour partielle commission:`, { 
            changes: Object.keys(changes), 
            updates: updates.slice(0, -1) // Exclure updated_at du log
        });

        await db.query(updateQuery, params);
        
        // Récupérer la commission mise à jour
        const selectQuery = `
            SELECT c.*, u.name as created_by_name,
                   (SELECT COUNT(*) FROM commission_members cm WHERE cm.commission_id = c.id) as member_count
            FROM commissions c
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.id = ?
        `;
        const [updatedCommission] = await db.query(selectQuery, [commissionId]);

        console.log(`✅ [${req.requestId}] Commission modifiée partiellement avec succès: ${commissionId}`);
        console.log(`📊 [${req.requestId}] Changements appliqués:`, changes);
        
        res.json({
            success: true,
            message: 'Commission modifiée partiellement avec succès',
            data: updatedCommission[0],
            changes: changes,
            modified_fields: Object.keys(changes).length,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR modification partielle commission:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la modification partielle de la commission',
            requestId: req.requestId
        });
    }
});

// 📌 Supprimer une commission
router.delete('/supprimer/:id', async (req, res) => {
    try {
        const commissionId = req.params.id;
        const { force } = req.query; // Paramètre pour forcer la suppression même avec des membres
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Suppression commission ID: ${commissionId}`);
        console.log(`📥 [${req.requestId}] Force suppression:`, force === 'true');
        
        // Vérifier que la commission existe
        const [commissionExists] = await db.query('SELECT * FROM commissions WHERE id = ?', [commissionId]);
        if (commissionExists.length === 0) {
            console.log(`❌ [${req.requestId}] Commission non trouvée: ${commissionId}`);
            return res.status(404).json({ 
                error: 'Commission non trouvée',
                requestId: req.requestId
            });
        }

        // Vérifier s'il y a des membres associés
        const [members] = await db.query('SELECT COUNT(*) as count FROM commission_members WHERE commission_id = ?', [commissionId]);
        const memberCount = members[0].count;

        // Vérifier s'il y a des élections associées
        const [elections] = await db.query('SELECT COUNT(*) as count FROM commission_elections WHERE commission_id = ?', [commissionId]);
        const electionCount = elections[0].count;

        // Si force n'est pas activé et qu'il y a des associations
        if (force !== 'true' && (memberCount > 0 || electionCount > 0)) {
            return res.status(400).json({ 
                error: `Impossible de supprimer la commission. Elle contient ${memberCount} membre(s) et ${electionCount} association(s) d'élection(s). Utilisez force=true pour forcer la suppression.`,
                member_count: memberCount,
                election_count: electionCount,
                requestId: req.requestId
            });
        }

        const commission = commissionExists[0];

        // Si force est activé, supprimer d'abord les associations
        if (force === 'true') {
            console.log(`🔥 [${req.requestId}] Suppression forcée - Nettoyage des associations`);
            
            // Supprimer les associations avec les élections
            if (electionCount > 0) {
                await db.query('DELETE FROM commission_elections WHERE commission_id = ?', [commissionId]);
                console.log(`🗑️ [${req.requestId}] ${electionCount} association(s) élection supprimée(s)`);
            }
            
            // Supprimer les membres
            if (memberCount > 0) {
                await db.query('DELETE FROM commission_members WHERE commission_id = ?', [commissionId]);
                console.log(`🗑️ [${req.requestId}] ${memberCount} membre(s) supprimé(s)`);
            }
        }

        // Supprimer la commission
        await db.query('DELETE FROM commissions WHERE id = ?', [commissionId]);

        console.log(`✅ [${req.requestId}] Commission supprimée avec succès: ${commission.name} (${commissionId})`);
        
        res.json({
            success: true,
            message: 'Commission supprimée avec succès',
            deleted_commission: {
                id: commissionId,
                name: commission.name,
                type: commission.type
            },
            deleted_associations: {
                members: memberCount,
                elections: electionCount
            },
            forced: force === 'true',
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR suppression commission:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la suppression de la commission',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer une commission par ID avec ses membres
router.get('/recuperer/:id', async (req, res) => {
    try {
        const commissionId = req.params.id;
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération commission ID: ${commissionId}`);
        
        const commissionQuery = `
            SELECT c.*, u.name as created_by_name
            FROM commissions c
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.id = ?
        `;
        
        const membersQuery = `
            SELECT * FROM commission_members 
            WHERE commission_id = ? 
            ORDER BY 
                CASE role 
                    WHEN 'president' THEN 1 
                    WHEN 'vice-president' THEN 2 
                    WHEN 'secretaire' THEN 3 
                    WHEN 'rapporteur' THEN 4 
                    WHEN 'membre' THEN 5 
                END, name
        `;
        
        const [commissionResults] = await db.query(commissionQuery, [commissionId]);
        
        if (commissionResults.length === 0) {
            console.log(`❌ [${req.requestId}] Commission non trouvée: ${commissionId}`);
            return res.status(404).json({ 
                error: 'Commission non trouvée',
                requestId: req.requestId
            });
        }

        const [memberResults] = await db.query(membersQuery, [commissionId]);

        const commission = commissionResults[0];
        commission.members = memberResults;

        console.log(`✅ [${req.requestId}] Commission trouvée: ${commission.name} avec ${memberResults.length} membres`);
        res.json({
            success: true,
            message: 'Commission récupérée avec succès',
            data: commission,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération commission:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// ========================================
// 📌 ROUTES MEMBRES DE COMMISSION
// ========================================

// 📌 Ajouter un membre à une commission
router.post('/membres/ajouter', async (req, res) => {
    try {
        const { 
            id, // ID optionnel du frontend
            commission_id,
            name, 
            role,
            phone,
            description,
            sous_commission // ✅ NOUVEAU CHAMP
        } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Ajout membre à commission`);
        console.log(`📥 [${req.requestId}] Données reçues:`, { 
            id: id || 'sera généré', commission_id, name, role, phone, description, sous_commission 
        });
        
        // Validation des champs obligatoires (description et sous_commission sont optionnels)
        if (!commission_id || !name || !role) {
            console.log(`❌ [${req.requestId}] Champs obligatoires manquants`);
            return res.status(400).json({ 
                error: 'Les champs commission_id, name et role sont requis',
                requestId: req.requestId
            });
        }

        // Validation du rôle
        const validRoles = ['president', 'vice-president', 'secretaire', 'membre', 'rapporteur'];
        if (!validRoles.includes(role)) {
            return res.status(400).json({ 
                error: 'Rôle invalide. Rôles valides: ' + validRoles.join(', '),
                requestId: req.requestId
            });
        }

        // Vérifier que la commission existe
        const [commissionExists] = await db.query('SELECT id, name FROM commissions WHERE id = ?', [commission_id]);
        if (commissionExists.length === 0) {
            console.log(`❌ [${req.requestId}] Commission non trouvée: ${commission_id}`);
            return res.status(404).json({ 
                error: 'Commission non trouvée',
                requestId: req.requestId
            });
        }

        // 🎯 SPÉCIFICITÉ : Générer ID seulement si pas fourni par le frontend
        const memberId = id || generateCustomId();
        
        console.log(`🎯 [${req.requestId}] ID membre: ${memberId} ${id ? '(fourni par frontend)' : '(généré)'}`);

        // Vérifier l'unicité du rôle président/vice-président par commission
        if (role === 'president' || role === 'vice-president') {
            const [existingRole] = await db.query(
                'SELECT id FROM commission_members WHERE commission_id = ? AND role = ?', 
                [commission_id, role]
            );
            if (existingRole.length > 0) {
                return res.status(400).json({ 
                    error: `Un ${role} existe déjà pour cette commission`,
                    requestId: req.requestId
                });
            }
        }

        // Vérifier si l'ID existe déjà (si fourni par le frontend)
        if (id) {
            const [idExists] = await db.query('SELECT id FROM commission_members WHERE id = ?', [id]);
            if (idExists.length > 0) {
                return res.status(400).json({ 
                    error: 'Cet ID de membre existe déjà',
                    requestId: req.requestId
                });
            }
        }

        // Insérer le nouveau membre
        const insertQuery = `
            INSERT INTO commission_members (
                id, commission_id, name, role, phone, description, sous_commission
            ) 
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `;
        
        const insertParams = [
            memberId, commission_id, name, role, phone || null, description || null, sous_commission || null
        ];
        
        await db.query(insertQuery, insertParams);
        
        // Récupérer le membre créé avec les informations de la commission
        const selectQuery = `
            SELECT cm.*, c.name as commission_name, c.type as commission_type
            FROM commission_members cm
            LEFT JOIN commissions c ON cm.commission_id = c.id
            WHERE cm.id = ?
        `;
        const [memberDetails] = await db.query(selectQuery, [memberId]);

        console.log(`✅ [${req.requestId}] Membre ajouté avec succès: ${name} (${role}) - ID: ${memberId}`);
        
        res.status(201).json({
            success: true,
            message: 'Membre ajouté à la commission avec succès',
            id: memberId,
            member: memberDetails[0],
            id_source: id ? 'frontend' : 'generated',
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR ajout membre:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de l\'ajout du membre',
            requestId: req.requestId
        });
    }
});

// 📌 Modifier un membre de commission (PATCH)
router.patch('/membres/modifier/:id', async (req, res) => {
    try {
        const memberId = req.params.id;
        const { name, role, phone, description, sous_commission } = req.body; // ✅ AJOUT SOUS_COMMISSION
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Modification membre ID: ${memberId}`);
        console.log(`📥 [${req.requestId}] Données à modifier:`, { name, role, phone, description, sous_commission });
        
        // Vérifier que le membre existe
        const [memberExists] = await db.query('SELECT * FROM commission_members WHERE id = ?', [memberId]);
        if (memberExists.length === 0) {
            console.log(`❌ [${req.requestId}] Membre non trouvé: ${memberId}`);
            return res.status(404).json({ 
                error: 'Membre non trouvé',
                requestId: req.requestId
            });
        }

        const originalMember = memberExists[0];

        // Validation du rôle si fourni
        if (role !== undefined) {
            const validRoles = ['president', 'vice-president', 'secretaire', 'membre', 'rapporteur'];
            if (!validRoles.includes(role)) {
                return res.status(400).json({ 
                    error: 'Rôle invalide. Rôles valides: ' + validRoles.join(', '),
                    requestId: req.requestId
                });
            }

            // Vérifier l'unicité du rôle président/vice-président si changement
            if ((role === 'president' || role === 'vice-president') && role !== originalMember.role) {
                const [existingRole] = await db.query(
                    'SELECT id FROM commission_members WHERE commission_id = ? AND role = ? AND id != ?', 
                    [originalMember.commission_id, role, memberId]
                );
                if (existingRole.length > 0) {
                    return res.status(400).json({ 
                        error: `Un ${role} existe déjà pour cette commission`,
                        requestId: req.requestId
                    });
                }
            }
        }

        // Construire la requête de mise à jour dynamiquement
        const updates = [];
        const params = [];
        const changes = {};
        
        if (name !== undefined && name !== originalMember.name) {
            updates.push('name = ?');
            params.push(name);
            changes.name = { from: originalMember.name, to: name };
        }
        
        if (role !== undefined && role !== originalMember.role) {
            updates.push('role = ?');
            params.push(role);
            changes.role = { from: originalMember.role, to: role };
        }
        
        if (phone !== undefined && phone !== originalMember.phone) {
            updates.push('phone = ?');
            params.push(phone);
            changes.phone = { from: originalMember.phone, to: phone };
        }

        if (description !== undefined && description !== originalMember.description) {
            updates.push('description = ?');
            params.push(description);
            changes.description = { from: originalMember.description, to: description };
        }

        // ✅ AJOUT DE LA GESTION DE SOUS_COMMISSION
        if (sous_commission !== undefined && sous_commission !== originalMember.sous_commission) {
            updates.push('sous_commission = ?');
            params.push(sous_commission);
            changes.sous_commission = { from: originalMember.sous_commission, to: sous_commission };
        }

        if (updates.length === 0) {
            console.log(`⚠️ [${req.requestId}] Aucune modification nécessaire`);
            return res.json({
                success: true,
                message: 'Aucune modification nécessaire - Membre inchangé',
                data: originalMember,
                changes: {},
                requestId: req.requestId
            });
        }

        // Ajouter updated_at et l'ID pour la clause WHERE
        updates.push('updated_at = CURRENT_TIMESTAMP');
        params.push(memberId);

        const updateQuery = `UPDATE commission_members SET ${updates.join(', ')} WHERE id = ?`;
        
        console.log(`📝 [${req.requestId}] Mise à jour membre:`, { 
            changes: Object.keys(changes), 
            updates: updates.slice(0, -1) // Exclure updated_at du log
        });

        await db.query(updateQuery, params);
        
        // Récupérer le membre mis à jour avec les informations de la commission
        const selectQuery = `
            SELECT cm.*, c.name as commission_name, c.type as commission_type
            FROM commission_members cm
            LEFT JOIN commissions c ON cm.commission_id = c.id
            WHERE cm.id = ?
        `;
        const [updatedMember] = await db.query(selectQuery, [memberId]);

        console.log(`✅ [${req.requestId}] Membre modifié avec succès: ${memberId}`);
        console.log(`📊 [${req.requestId}] Changements appliqués:`, changes);
        
        res.json({
            success: true,
            message: 'Membre modifié avec succès',
            data: updatedMember[0],
            changes: changes,
            modified_fields: Object.keys(changes).length,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR modification membre:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la modification du membre',
            requestId: req.requestId
        });
    }
});

// 📌 Supprimer un membre de commission
router.delete('/membres/supprimer/:id', async (req, res) => {
    try {
        const memberId = req.params.id;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Suppression membre ID: ${memberId}`);
        
        // Vérifier que le membre existe
        const [memberExists] = await db.query(`
            SELECT cm.*, c.name as commission_name, c.type as commission_type
            FROM commission_members cm
            LEFT JOIN commissions c ON cm.commission_id = c.id
            WHERE cm.id = ?
        `, [memberId]);
        
        if (memberExists.length === 0) {
            console.log(`❌ [${req.requestId}] Membre non trouvé: ${memberId}`);
            return res.status(404).json({ 
                error: 'Membre non trouvé',
                requestId: req.requestId
            });
        }

        const member = memberExists[0];

        // Supprimer le membre
        await db.query('DELETE FROM commission_members WHERE id = ?', [memberId]);

        console.log(`✅ [${req.requestId}] Membre supprimé avec succès: ${member.name} (${member.role}) de la commission ${member.commission_name}`);
        
        res.json({
            success: true,
            message: 'Membre supprimé avec succès',
            deleted_member: {
                id: memberId,
                name: member.name,
                role: member.role,
                commission_id: member.commission_id,
                commission_name: member.commission_name,
                commission_type: member.commission_type
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR suppression membre:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la suppression du membre',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les membres d'une commission
router.get('/membres/:commissionId', async (req, res) => {
    try {
        const commissionId = req.params.commissionId;
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération membres commission: ${commissionId}`);

        const query = `
            SELECT cm.*, c.name as commission_name, c.type as commission_type
            FROM commission_members cm
            LEFT JOIN commissions c ON cm.commission_id = c.id
            WHERE cm.commission_id = ?
            ORDER BY 
                CASE cm.role 
                    WHEN 'president' THEN 1 
                    WHEN 'vice-president' THEN 2 
                    WHEN 'secretaire' THEN 3 
                    WHEN 'rapporteur' THEN 4 
                    WHEN 'membre' THEN 5 
                END, cm.name
        `;
        
        const [results] = await db.query(query, [commissionId]);
        console.log(`✅ [${req.requestId}] ${results.length} membres récupérés`);
        
        res.json({
            success: true,
            message: 'Membres de la commission récupérés avec succès',
            data: results,
            count: results.length,
            commissionId: commissionId,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération membres:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// ========================================
// 📌 ROUTES ASSOCIATIONS COMMISSION-ÉLECTIONS
// ========================================

// 📌 Associer une commission à une élection
router.post('/elections/associer', async (req, res) => {
    try {
        const { commission_id, election_id } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Association commission-élection`);
        console.log(`📥 [${req.requestId}] Données:`, { commission_id, election_id });
        
        // Validation des champs obligatoires
        if (!commission_id || !election_id) {
            return res.status(400).json({ 
                error: 'Les champs commission_id et election_id sont requis',
                requestId: req.requestId
            });
        }

        // Vérifier que la commission existe
        const [commissionExists] = await db.query('SELECT id, name FROM commissions WHERE id = ?', [commission_id]);
        if (commissionExists.length === 0) {
            return res.status(404).json({ 
                error: 'Commission non trouvée',
                requestId: req.requestId
            });
        }

        // Vérifier que l'élection existe
        const [electionExists] = await db.query('SELECT id, designation FROM elections WHERE id = ?', [election_id]);
        if (electionExists.length === 0) {
            return res.status(404).json({ 
                error: 'Élection non trouvée',
                requestId: req.requestId
            });
        }

        // Vérifier si l'association existe déjà
        const [associationExists] = await db.query(
            'SELECT id FROM commission_elections WHERE commission_id = ? AND election_id = ?', 
            [commission_id, election_id]
        );
        if (associationExists.length > 0) {
            return res.status(400).json({ 
                error: 'Cette commission est déjà associée à cette élection',
                requestId: req.requestId
            });
        }

        // Créer l'association
        const associationId = generateCustomId();
        await db.query(
            'INSERT INTO commission_elections (id, commission_id, election_id) VALUES (?, ?, ?)',
            [associationId, commission_id, election_id]
        );

        console.log(`✅ [${req.requestId}] Association créée: ${commissionExists[0].name} ↔ ${electionExists[0].designation}`);
        
        res.status(201).json({
            success: true,
            message: 'Association commission-élection créée avec succès',
            id: associationId,
            association: {
                id: associationId,
                commission: commissionExists[0],
                election: electionExists[0]
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR association:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les élections d'une commission
router.get('/elections/:commissionId', async (req, res) => {
    try {
        const commissionId = req.params.commissionId;
        
        const query = `
            SELECT e.*, ce.created_at as association_date
            FROM commission_elections ce
            JOIN elections e ON ce.election_id = e.id
            WHERE ce.commission_id = ?
            ORDER BY e.date DESC
        `;
        
        const [results] = await db.query(query, [commissionId]);
        
        res.json({
            success: true,
            message: 'Élections de la commission récupérées avec succès',
            data: results,
            count: results.length,
            commissionId: commissionId,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération élections:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Statistiques des commissions
router.get('/stats/general', async (req, res) => {
    console.log(`📊 [${req.requestId}] DÉBUT - Statistiques commissions`);
    
    try {
        const queries = [
            'SELECT COUNT(*) as total FROM commissions',
            'SELECT type, COUNT(*) as count FROM commissions GROUP BY type',
            'SELECT status, COUNT(*) as count FROM commissions GROUP BY status',
            'SELECT COUNT(*) as total_members FROM commission_members',
            'SELECT COUNT(*) as total_associations FROM commission_elections'
        ];

        const [totalCommissions] = await db.query(queries[0]);
        const [byType] = await db.query(queries[1]);
        const [byStatus] = await db.query(queries[2]);
        const [totalMembers] = await db.query(queries[3]);
        const [totalAssociations] = await db.query(queries[4]);

        const stats = {
            total_commissions: totalCommissions[0].total,
            total_members: totalMembers[0].total_members,
            total_elections_associations: totalAssociations[0].total_associations,
            by_type: byType,
            by_status: byStatus
        };

        console.log(`✅ [${req.requestId}] Statistiques commissions récupérées`);
        res.json({
            success: true,
            message: "Statistiques des commissions récupérées avec succès",
            stats: stats,
            requestId: req.requestId
        });
    } catch (err) {
        console.error(`❌ [${req.requestId}] Erreur statistiques:`, err);
        return res.status(500).json({ 
            error: "Erreur interne du serveur.",
            requestId: req.requestId
        });
    }
});

module.exports = router;
