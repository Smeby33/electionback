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
🚀 [${timestamp}] NOUVELLE REQUÊTE - ${req.requestId}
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
✅ [${endTimestamp}] RÉPONSE ENVOYÉE - ${req.requestId}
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

// 📌 Récupérer tous les utilisateurs avec leurs informations de localisation
router.get('/getAllUsers', async (req, res) => {
    console.log(`🔍 [${req.requestId}] DÉBUT - Récupération de tous les utilisateurs`);
    
    try {
        const startTime = Date.now();
        const query = `
            SELECT 
                u.id, u.name, u.email, u.role, u.status, u.email_verified,
                u.last_login, u.created_at, u.updated_at,
                l.name as location_name, l.code as location_code, l.type as location_type,
                creator.name as created_by_name
            FROM users u
            LEFT JOIN locations l ON u.location_id = l.id
            LEFT JOIN users creator ON u.created_by = creator.id
            ORDER BY u.created_at DESC
        `;
        
        console.log(`📊 [${req.requestId}] Exécution requête SQL - getAllUsers`);
        const [results] = await db.query(query);
        const queryTime = Date.now() - startTime;
        
        console.log(`✅ [${req.requestId}] Succès - ${results.length} utilisateurs trouvés en ${queryTime}ms`);
        console.log(`📋 [${req.requestId}] Aperçu données:`, {
            total: results.length,
            premiers_utilisateurs: results.slice(0, 3).map(u => ({ id: u.id, name: u.name, email: u.email }))
        });
        
        res.json(results);
    } catch (err) {
        console.error(`❌ [${req.requestId}] ERREUR getAllUsers:`, {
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

// 📌 Récupérer un utilisateur par son ID avec ses informations de localisation
router.get('/getUser/:id', async (req, res) => {
    const userId = req.params.id;
    console.log(`🔍 [${req.requestId}] DÉBUT - Recherche utilisateur par ID: "${userId}"`);
    console.log(`📝 [${req.requestId}] Type d'ID détecté: ${userId.includes('-') ? 'UUID/Firebase' : 'ID personnalisé'}`);
    
    try {
        const startTime = Date.now();
        const query = `
            SELECT 
                u.id, u.name, u.email, u.role, u.location_id, u.status, 
                u.email_verified, u.last_login, u.created_at, u.updated_at,
                l.name as location_name, l.code as location_code, l.type as location_type,
                creator.name as created_by_name
            FROM users u
            LEFT JOIN locations l ON u.location_id = l.id
            LEFT JOIN users creator ON u.created_by = creator.id
            WHERE u.id = ? 
            LIMIT 1
        `;
        
        console.log(`📊 [${req.requestId}] Exécution requête SQL - getUser par ID`);
        const [results] = await db.query(query, [userId]);
        const queryTime = Date.now() - startTime;
        
        console.log(`📊 [${req.requestId}] Résultat SQL en ${queryTime}ms:`, {
            found: results.length > 0,
            user_preview: results.length > 0 ? {
                id: results[0].id,
                name: results[0].name,
                email: results[0].email,
                role: results[0].role,
                status: results[0].status,
                location: results[0].location_name
            } : null
        });
        
        if (results.length === 0) {
            console.log(`⚠️ [${req.requestId}] Utilisateur non trouvé pour ID: "${userId}"`);
            return res.status(404).json({ 
                error: "Utilisateur non trouvé",
                requestId: req.requestId,
                searchedId: userId
            });
        }
        
        const user = results[0];
        console.log(`✅ [${req.requestId}] Utilisateur trouvé et retourné: ${user.name} (${user.email})`);
        res.status(200).json(user);
    } catch (err) {
        console.error(`❌ [${req.requestId}] ERREUR getUser:`, {
            searchedId: userId,
            message: err.message,
            code: err.code,
            sqlState: err.sqlState,
            stack: err.stack.split('\n').slice(0, 3)
        });
        res.status(500).json({ 
            error: "Une erreur interne est survenue.",
            requestId: req.requestId,
            searchedId: userId
        });
    }
});

// 📌 Récupérer un utilisateur par son email avec ses informations de localisation
router.get('/getUserByEmail/:email', async (req, res) => {
    const userEmail = req.params.email;
    console.log(`🔍 [${req.requestId}] DÉBUT - Recherche utilisateur par email: "${userEmail}"`);
    console.log(`📧 [${req.requestId}] Validation email: ${/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userEmail) ? 'VALIDE' : 'INVALIDE'}`);
    
    try {
        const startTime = Date.now();
        const query = `
            SELECT 
                u.id, u.name, u.email, u.role, u.location_id, u.status, 
                u.email_verified, u.last_login, u.created_at, u.updated_at,
                l.name as location_name, l.code as location_code, l.type as location_type,
                creator.name as created_by_name
            FROM users u
            LEFT JOIN locations l ON u.location_id = l.id
            LEFT JOIN users creator ON u.created_by = creator.id
            WHERE u.email = ? 
            LIMIT 1
        `;
        
        console.log(`📊 [${req.requestId}] Exécution requête SQL - getUserByEmail`);
        const [results] = await db.query(query, [userEmail]);
        const queryTime = Date.now() - startTime;
        
        console.log(`📊 [${req.requestId}] Résultat SQL en ${queryTime}ms:`, {
            found: results.length > 0,
            user_preview: results.length > 0 ? {
                id: results[0].id,
                name: results[0].name,
                email: results[0].email,
                role: results[0].role,
                status: results[0].status,
                location: results[0].location_name
            } : null
        });
        
        if (results.length === 0) {
            console.log(`⚠️ [${req.requestId}] Utilisateur non trouvé pour email: "${userEmail}"`);
            return res.status(404).json({ 
                error: "Utilisateur non trouvé",
                requestId: req.requestId,
                searchedEmail: userEmail
            });
        }
        
        const user = results[0];
        console.log(`✅ [${req.requestId}] Utilisateur trouvé: ${user.name} (ID: ${user.id})`);
        res.status(200).json(user);
    } catch (err) {
        console.error(`❌ [${req.requestId}] ERREUR getUserByEmail:`, {
            searchedEmail: userEmail,
            message: err.message,
            code: err.code,
            sqlState: err.sqlState,
            stack: err.stack.split('\n').slice(0, 3)
        });
        res.status(500).json({ 
            error: "Une erreur interne est survenue.",
            requestId: req.requestId,
            searchedEmail: userEmail
        });
    }
});

// 📌 Ajouter un nouvel utilisateur
router.post('/addUser', async (req, res) => {
    console.log("🚀 Requête reçue :", req.body);
    
    try {
        const { id, name, email, role, location_id, created_by } = req.body;
        
        // Validation des champs obligatoires
        if (!name || !email || !role) {
            console.log("❌ Erreur - Champs obligatoires manquants");
            return res.status(400).json({ 
                error: "Les champs name, email et role sont requis." 
            });
        }

        // Si l'ID n'est pas fourni (pas de Firebase), on génère un ID personnalisé
        let userId = id;
        if (!userId) {
            userId = generateCustomId();
            // Vérifier que l'ID généré n'existe pas déjà
            let attempts = 0;
            while (attempts < 5) {
                const [existingId] = await db.query('SELECT id FROM users WHERE id = ?', [userId]);
                if (existingId.length === 0) break;
                userId = generateCustomId();
                attempts++;
            }
        }

        // Validation du rôle
        const validRoles = ['super-admin', 'admin-national', 'admin-provincial'];
        if (!validRoles.includes(role)) {
            return res.status(400).json({ 
                error: "Rôle invalide. Les rôles valides sont : " + validRoles.join(', ') 
            });
        }

        // Validation de la localisation pour admin-provincial
        if (role === 'admin-provincial' && !location_id) {
            return res.status(400).json({ 
                error: "location_id est requis pour un admin-provincial" 
            });
        }

        // Vérifier si l'email existe déjà
        const [existingUser] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
        if (existingUser.length > 0) {
            return res.status(409).json({ error: "Un utilisateur avec cet email existe déjà" });
        }

        // Vérifier que la localisation existe si fournie
        if (location_id) {
            const [locationExists] = await db.query('SELECT id FROM locations WHERE id = ?', [location_id]);
            if (locationExists.length === 0) {
                return res.status(400).json({ error: "La localisation spécifiée n'existe pas" });
            }
        }

        const query = `
            INSERT INTO users (id, name, email, role, location_id, status, email_verified, created_by)
            VALUES (?, ?, ?, ?, ?, 'active', 0, ?)
        `;
        const values = [userId, name, email, role, location_id || null, created_by || null];
        
        console.log("📝 Valeurs pour l'insertion :", {userId, name, email, role, location_id, created_by});

        const [result] = await db.query(query, values);
        console.log("✅ Utilisateur ajouté avec succès :", result);
        
        res.status(201).json({ 
            message: "Utilisateur ajouté avec succès", 
            id: userId,
            user: { id: userId, name, email, role, location_id, status: 'active' }
        });
    } catch (error) {
        console.error("❌ Erreur serveur :", error);
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ error: "Un utilisateur avec cet email existe déjà" });
        } else {
            res.status(500).json({ error: "Erreur interne du serveur." });
        }
    }
});

// 📌 Connexion utilisateur (login) - Vérification via Firebase
router.post('/login', async (req, res) => {
    const { email, firebase_uid } = req.body;
    console.log(`🔐 [${req.requestId}] DÉBUT LOGIN - Email: "${email}", Firebase UID: ${firebase_uid ? 'FOURNI' : 'NON FOURNI'}`);
    
    if (!email) {
        console.log(`❌ [${req.requestId}] LOGIN ÉCHEC - Email manquant`);
        return res.status(400).json({ 
            error: "Email requis",
            requestId: req.requestId
        });
    }

    try {
        const startTime = Date.now();
        console.log(`📧 [${req.requestId}] Validation email: ${/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'VALIDE' : 'INVALIDE'}`);
        
        // Récupérer l'utilisateur avec ses informations de localisation
        const query = `
            SELECT 
                u.id, u.name, u.email, u.role, u.location_id, u.status, 
                u.email_verified, u.last_login,
                l.name as location_name, l.code as location_code, l.type as location_type
            FROM users u
            LEFT JOIN locations l ON u.location_id = l.id
            WHERE u.email = ? AND u.status = 'active'
            LIMIT 1
        `;
        
        console.log(`📊 [${req.requestId}] Recherche utilisateur actif pour login`);
        const [results] = await db.query(query, [email]);
        const queryTime = Date.now() - startTime;
        
        console.log(`📊 [${req.requestId}] Résultat recherche login en ${queryTime}ms:`, {
            found: results.length > 0,
            user_status: results.length > 0 ? results[0].status : 'N/A',
            user_role: results.length > 0 ? results[0].role : 'N/A',
            last_login: results.length > 0 ? results[0].last_login : 'N/A'
        });
        
        if (results.length === 0) {
            console.log(`⚠️ [${req.requestId}] LOGIN ÉCHEC - Utilisateur non trouvé ou inactif: "${email}"`);
            return res.status(401).json({ 
                error: "Utilisateur non trouvé ou compte inactif",
                requestId: req.requestId
            });
        }

        const user = results[0];
        console.log(`👤 [${req.requestId}] Utilisateur trouvé: ${user.name} (${user.role}) - Dernière connexion: ${user.last_login}`);

        // Mettre à jour la dernière connexion
        console.log(`🔄 [${req.requestId}] Mise à jour last_login pour utilisateur ID: ${user.id}`);
        const updateStart = Date.now();
        await db.query('UPDATE users SET last_login = NOW() WHERE id = ?', [user.id]);
        const updateTime = Date.now() - updateStart;
        
        console.log(`✅ [${req.requestId}] LOGIN RÉUSSI en ${updateTime}ms - ${user.name} (${email})`);
        console.log(`📊 [${req.requestId}] Informations session:`, {
            user_id: user.id,
            role: user.role,
            location: user.location_name || 'AUCUNE',
            email_verified: user.email_verified
        });
        
        res.status(200).json({ 
            message: "Connexion réussie", 
            user: user,
            requestId: req.requestId,
            loginTime: new Date().toISOString()
        });
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR LOGIN:`, {
            email: email,
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        res.status(500).json({ 
            error: "Erreur lors de la connexion",
            requestId: req.requestId
        });
    }
});

// 📌 Mettre à jour un utilisateur (modification partielle)
router.patch('/updateUser/:id', async (req, res) => {
    const userId = req.params.id;
    const fields = req.body;
    console.log("🔄 PATCH /updateUser/", userId);
    console.log("Champs à modifier :", fields);
    
    if (Object.keys(fields).length === 0) {
        console.log("❌ Aucun champ à mettre à jour");
        return res.status(400).json({ error: "Aucune donnée à mettre à jour." });
    }

    // Champs autorisés à la modification
    const allowedFields = ['name', 'email', 'role', 'location_id', 'status', 'email_verified'];
    const updateFields = {};
    
    // Filtrer les champs autorisés
    Object.keys(fields).forEach(key => {
        if (allowedFields.includes(key)) {
            updateFields[key] = fields[key];
        }
    });

    if (Object.keys(updateFields).length === 0) {
        return res.status(400).json({ error: "Aucun champ valide à mettre à jour." });
    }

    try {
        // Vérifier si l'utilisateur existe
        const [existingUser] = await db.query('SELECT id FROM users WHERE id = ?', [userId]);
        if (existingUser.length === 0) {
            return res.status(404).json({ error: "Utilisateur non trouvé." });
        }

        // Vérifier l'email unique si modifié
        if (updateFields.email) {
            const [emailExists] = await db.query('SELECT id FROM users WHERE email = ? AND id != ?', [updateFields.email, userId]);
            if (emailExists.length > 0) {
                return res.status(409).json({ error: "Cet email est déjà utilisé par un autre utilisateur" });
            }
        }

        // Vérifier la localisation si modifiée
        if (updateFields.location_id) {
            const [locationExists] = await db.query('SELECT id FROM locations WHERE id = ?', [updateFields.location_id]);
            if (locationExists.length === 0) {
                return res.status(400).json({ error: "La localisation spécifiée n'existe pas" });
            }
        }

        // Construire la requête de mise à jour
        const setClause = Object.keys(updateFields).map(key => `${key} = ?`).join(', ');
        const values = Object.values(updateFields);
        values.push(userId);
        
        const query = `UPDATE users SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
        console.log("📝 Requête SQL :", query);
        console.log("📝 Valeurs :", values);
        
        const [result] = await db.query(query, values);
        console.log("Résultat SQL :", result);
        
        if (result.affectedRows === 0) {
            console.log("❌ Utilisateur non trouvé pour l'ID :", userId);
            return res.status(404).json({ error: "Utilisateur non trouvé." });
        }
        
        console.log("✅ Utilisateur mis à jour avec succès");
        res.status(200).json({ message: "Utilisateur mis à jour avec succès." });
    } catch (error) {
        console.error("❌ Erreur lors de la mise à jour :", error);
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ error: "Cet email est déjà utilisé" });
        } else {
            res.status(500).json({ error: "Erreur interne du serveur." });
        }
    }
});

// 📌 Migrer l'ID d'un utilisateur vers Firebase (identifié par email)
router.patch('/migrateToFirebase/:email', async (req, res) => {
    const userEmail = req.params.email;
    const { firebase_id, name, email, role, location_id, status, email_verified } = req.body;
    
    console.log(`🔄 [${req.requestId}] DÉBUT MIGRATION - Email: "${userEmail}" vers Firebase ID: "${firebase_id}"`);
    
    // Validation de l'ID Firebase
    if (!firebase_id) {
        console.log(`❌ [${req.requestId}] MIGRATION ÉCHEC - firebase_id manquant`);
        return res.status(400).json({ 
            error: "firebase_id est requis pour la migration.",
            requestId: req.requestId
        });
    }

    try {
        // 1️⃣ Vérifier si l'utilisateur actuel existe par email
        console.log(`📊 [${req.requestId}] Recherche utilisateur par email: "${userEmail}"`);
        const [currentUser] = await db.query('SELECT * FROM users WHERE email = ?', [userEmail]);
        
        if (currentUser.length === 0) {
            console.log(`❌ [${req.requestId}] MIGRATION ÉCHEC - Utilisateur non trouvé pour email: "${userEmail}"`);
            return res.status(404).json({ 
                error: "Utilisateur avec cet email non trouvé.",
                searchedEmail: userEmail,
                requestId: req.requestId
            });
        }

        const user = currentUser[0];
        console.log(`✅ [${req.requestId}] Utilisateur trouvé: ${user.name} (ID actuel: ${user.id})`);

        // 2️⃣ Vérifier si l'ID Firebase existe déjà (mais pas pour le même utilisateur)
        console.log(`📊 [${req.requestId}] Vérification existence ID Firebase: "${firebase_id}"`);
        const [existingFirebaseUser] = await db.query('SELECT id, email FROM users WHERE id = ? AND email != ?', [firebase_id, userEmail]);
        
        if (existingFirebaseUser.length > 0) {
            console.log(`❌ [${req.requestId}] MIGRATION ÉCHEC - ID Firebase existe déjà pour un autre utilisateur: ${existingFirebaseUser[0].email}`);
            return res.status(409).json({ 
                error: "L'ID Firebase existe déjà pour un autre utilisateur",
                existingUser: existingFirebaseUser[0].email,
                firebase_id: firebase_id,
                requestId: req.requestId
            });
        }

        // 3️⃣ Si l'ID Firebase est déjà le même, pas besoin de migrer
        if (user.id === firebase_id) {
            console.log(`ℹ️ [${req.requestId}] MIGRATION DÉJÀ EFFECTUÉE - Utilisateur a déjà l'ID Firebase: "${firebase_id}"`);
            return res.status(200).json({ 
                message: "L'utilisateur a déjà cet ID Firebase",
                id: firebase_id,
                user: user,
                requestId: req.requestId
            });
        }

        // 4️⃣ Préparer les champs à mettre à jour
        const updateFields = {
            name: name || user.name,
            email: email || user.email,
            role: role || user.role,
            location_id: location_id !== undefined ? location_id : user.location_id,
            status: status || user.status,
            email_verified: email_verified !== undefined ? email_verified : user.email_verified
        };

        console.log(`📝 [${req.requestId}] Champs à migrer:`, updateFields);

        // 5️⃣ Vérifier l'email unique si modifié
        if (updateFields.email !== user.email) {
            console.log(`📊 [${req.requestId}] Vérification unicité email: "${updateFields.email}"`);
            const [emailExists] = await db.query('SELECT id, email FROM users WHERE email = ? AND id != ?', [updateFields.email, user.id]);
            if (emailExists.length > 0) {
                console.log(`❌ [${req.requestId}] MIGRATION ÉCHEC - Email existe déjà pour un autre utilisateur: ${emailExists[0].id}`);
                return res.status(409).json({ 
                    error: "Cet email est déjà utilisé par un autre utilisateur",
                    conflictingUserId: emailExists[0].id,
                    requestId: req.requestId
                });
            }
        }

        // 6️⃣ Vérifier la localisation si modifiée
        if (updateFields.location_id && updateFields.location_id !== user.location_id) {
            console.log(`📊 [${req.requestId}] Vérification localisation: "${updateFields.location_id}"`);
            const [locationExists] = await db.query('SELECT id FROM locations WHERE id = ?', [updateFields.location_id]);
            if (locationExists.length === 0) {
                console.log(`❌ [${req.requestId}] MIGRATION ÉCHEC - Localisation inexistante: ${updateFields.location_id}`);
                return res.status(400).json({ 
                    error: "La localisation spécifiée n'existe pas",
                    location_id: updateFields.location_id,
                    requestId: req.requestId
                });
            }
        }

        // 7️⃣ **SOLUTION CORRIGÉE** - Désactiver temporairement la contrainte ou utiliser une approche différente
        console.log(`🔄 [${req.requestId}] Début migration avec approche par UPDATE`);
        await db.query('START TRANSACTION');

        try {
            // 🎯 NOUVELLE APPROCHE : Créer un utilisateur temporaire, puis supprimer l'ancien, puis renommer
            const tempId = 'TEMP_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
            
            console.log(`📝 [${req.requestId}] Étape 1: Création utilisateur temporaire avec ID: ${tempId}`);
            
            // Créer l'utilisateur temporaire avec un email temporaire pour éviter le conflit
            const tempEmail = `TEMP_${Date.now()}@migration.temp`;
            const insertTempQuery = `
                INSERT INTO users (id, name, email, role, location_id, status, email_verified, last_login, created_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;
            const insertTempValues = [
                tempId,
                updateFields.name,
                tempEmail, // Email temporaire
                updateFields.role,
                updateFields.location_id,
                updateFields.status,
                updateFields.email_verified,
                user.last_login,
                user.created_by,
                user.created_at
            ];

            await db.query(insertTempQuery, insertTempValues);
            console.log(`✅ [${req.requestId}] Étape 1 terminée: Utilisateur temporaire créé`);

            // Étape 2: Supprimer l'ancien utilisateur (libère l'email)
            console.log(`🗑️ [${req.requestId}] Étape 2: Suppression ancien utilisateur: ${user.id}`);
            await db.query('DELETE FROM users WHERE id = ?', [user.id]);
            console.log(`✅ [${req.requestId}] Étape 2 terminée: Ancien utilisateur supprimé`);

            // Étape 3: Mettre à jour l'utilisateur temporaire avec l'ID Firebase et le bon email
            console.log(`🔄 [${req.requestId}] Étape 3: Mise à jour vers Firebase ID et email final`);
            const updateFinalQuery = `
                UPDATE users 
                SET id = ?, email = ?, updated_at = CURRENT_TIMESTAMP 
                WHERE id = ?
            `;
            await db.query(updateFinalQuery, [firebase_id, updateFields.email, tempId]);
            console.log(`✅ [${req.requestId}] Étape 3 terminée: Migration vers Firebase ID réussie`);

            // Confirmer la transaction
            await db.query('COMMIT');
            console.log(`✅ [${req.requestId}] Transaction migration réussie`);

            console.log(`🎉 [${req.requestId}] MIGRATION RÉUSSIE: "${user.id}" → "${firebase_id}" pour email: "${userEmail}"`);
            
            res.status(200).json({ 
                message: "Migration vers Firebase réussie",
                old_id: user.id,
                new_id: firebase_id,
                email: updateFields.email,
                user: {
                    id: firebase_id,
                    name: updateFields.name,
                    email: updateFields.email,
                    role: updateFields.role,
                    location_id: updateFields.location_id,
                    status: updateFields.status
                },
                requestId: req.requestId
            });

        } catch (transactionError) {
            // Annuler la transaction en cas d'erreur
            await db.query('ROLLBACK');
            console.error(`❌ [${req.requestId}] ROLLBACK transaction:`, transactionError);
            throw transactionError;
        }

    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR MIGRATION:`, {
            email: userEmail,
            firebase_id: firebase_id,
            message: error.message,
            code: error.code,
            sqlState: error.sqlState,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ 
                error: "L'ID Firebase ou l'email existe déjà",
                details: error.sqlMessage,
                requestId: req.requestId
            });
        } else {
            res.status(500).json({ 
                error: "Erreur interne du serveur lors de la migration",
                requestId: req.requestId
            });
        }
    }
});

// 📌 Supprimer un utilisateur (soft delete)
router.delete('/deleteUser/:id', async (req, res) => {
    const userId = req.params.id;

    try {
        // Vérifier si l'utilisateur existe
        const [existingUser] = await db.query('SELECT id FROM users WHERE id = ?', [userId]);
        if (existingUser.length === 0) {
            return res.status(404).json({ error: "Utilisateur non trouvé." });
        }

        // Soft delete - marquer comme inactif
        const [result] = await db.query('UPDATE users SET status = "inactive", updated_at = CURRENT_TIMESTAMP WHERE id = ?', [userId]);
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: "Utilisateur non trouvé." });
        }

        console.log("✅ Utilisateur supprimé (désactivé) avec succès :", userId);
        res.status(200).json({ message: "Utilisateur supprimé avec succès." });
    } catch (error) {
        console.error("❌ Erreur lors de la suppression :", error);
        res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

// 📌 Récupérer les utilisateurs par rôle
router.get('/getUsersByRole/:role', async (req, res) => {
    const role = req.params.role;
    const validRoles = ['super-admin', 'admin-national', 'admin-provincial'];
    
    if (!validRoles.includes(role)) {
        return res.status(400).json({ error: "Rôle invalide" });
    }

    try {
        const query = `
            SELECT 
                u.id, u.name, u.email, u.role, u.status, u.email_verified,
                u.last_login, u.created_at,
                l.name as location_name, l.code as location_code, l.type as location_type
            FROM users u
            LEFT JOIN locations l ON u.location_id = l.id
            WHERE u.role = ? AND u.status = 'active'
            ORDER BY u.name
        `;
        const [results] = await db.query(query, [role]);
        console.log(`✅ Récupération des utilisateurs avec le rôle ${role} réussie`);
        res.json(results);
    } catch (err) {
        console.error("❌ Erreur SQL :", err);
        return res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

// 📌 Récupérer les utilisateurs par localisation
router.get('/getUsersByLocation/:locationId', async (req, res) => {
    const locationId = req.params.locationId;

    try {
        const query = `
            SELECT 
                u.id, u.name, u.email, u.role, u.status, u.email_verified,
                u.last_login, u.created_at,
                l.name as location_name, l.code as location_code, l.type as location_type
            FROM users u
            LEFT JOIN locations l ON u.location_id = l.id
            WHERE u.location_id = ? AND u.status = 'active'
            ORDER BY u.name
        `;
        const [results] = await db.query(query, [locationId]);
        console.log(`✅ Récupération des utilisateurs pour la localisation ${locationId} réussie`);
        res.json(results);
    } catch (err) {
        console.error("❌ Erreur SQL :", err);
        return res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

// ========================================
// 📌 ROUTES DE GESTION DES LOCATIONS
// ========================================

// 📌 Créer une nouvelle location
router.post('/creerunelocation', async (req, res) => {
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

        // Insérer la nouvelle location (sans created_by car il n'existe pas dans la table)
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
        let locationWithDetails;
        if (parent_id) {
            const [locationDetails] = await db.query(`
                SELECT l.*, p.name as parent_name, p.type as parent_type
                FROM locations l
                LEFT JOIN locations p ON l.parent_id = p.id
                WHERE l.id = ?
            `, [locationId]);
            locationWithDetails = locationDetails[0];
        } else {
            const [locationDetails] = await db.query('SELECT * FROM locations WHERE id = ?', [locationId]);
            locationWithDetails = locationDetails[0];
        }
        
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
router.get('/locations', async (req, res) => {
    try {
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
        console.log("✅ Récupération de toutes les locations réussie");
        res.json(results);
    } catch (err) {
        console.error("❌ Erreur SQL :", err);
        return res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

// 📌 Récupérer les locations par type (country, province, region, department)
router.get('/locations/type/:type', async (req, res) => {
    const type = req.params.type;
    const validTypes = ['country', 'province', 'region', 'department', 'centre'];
    
    if (!validTypes.includes(type)) {
        return res.status(400).json({ error: "Type de location invalide" });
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
        console.log(`✅ Récupération des locations de type ${type} réussie`);
        res.json(results);
    } catch (err) {
        console.error("❌ Erreur SQL :", err);
        return res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

// 📌 Récupérer les provinces du Gabon
router.get('/locations/provinces', async (req, res) => {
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
        console.log("✅ Récupération des provinces du Gabon réussie");
        res.json(results);
    } catch (err) {
        console.error("❌ Erreur SQL :", err);
        return res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

// 📌 Récupérer les enfants d'une location (ex: provinces d'un pays)
router.get('/locations/:parentId/children', async (req, res) => {
    const parentId = req.params.parentId;

    try {
        const query = `
            SELECT l.id, l.code, l.name, l.type, l.parent_id, l.status
            FROM locations l
            WHERE l.parent_id = ? AND l.status = 'active'
            ORDER BY l.name
        `;
        const [results] = await db.query(query, [parentId]);
        console.log(`✅ Récupération des enfants de la location ${parentId} réussie`);
        res.json(results);
    } catch (err) {
        console.error("❌ Erreur SQL :", err);
        return res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

// 📌 Récupérer une location spécifique par ID
router.get('/locations/:id', async (req, res) => {
    const locationId = req.params.id;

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
            return res.status(404).json({ error: "Location non trouvée" });
        }

        console.log(`✅ Récupération de la location ${locationId} réussie`);
        res.json(results[0]);
    } catch (err) {
        console.error("❌ Erreur SQL :", err);
        return res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

// 📌 Vérifier l'email unique (utilitaire pour les formulaires)
router.get('/checkEmail/:email', async (req, res) => {
    const email = req.params.email;

    try {
        const [results] = await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
        const isAvailable = results.length === 0;
        
        res.json({ 
            email: email, 
            available: isAvailable,
            message: isAvailable ? "Email disponible" : "Email déjà utilisé"
        });
    } catch (err) {
        console.error("❌ Erreur SQL :", err);
        return res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

// 📌 Statistiques des utilisateurs
router.get('/stats/users', async (req, res) => {
    try {
        const queries = [
            // Total utilisateurs actifs
            'SELECT COUNT(*) as total_active FROM users WHERE status = "active"',
            // Utilisateurs par rôle
            'SELECT role, COUNT(*) as count FROM users WHERE status = "active" GROUP BY role',
            // Utilisateurs par statut
            'SELECT status, COUNT(*) as count FROM users GROUP BY status',
            // Utilisateurs récents (dernières 7 jours)
            'SELECT COUNT(*) as recent FROM users WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)'
        ];

        const [totalActive] = await db.query(queries[0]);
        const [byRole] = await db.query(queries[1]);
        const [byStatus] = await db.query(queries[2]);
        const [recent] = await db.query(queries[3]);

        const stats = {
            total_active: totalActive[0].total_active,
            recent_users: recent[0].recent,
            by_role: byRole,
            by_status: byStatus
        };

        console.log("✅ Récupération des statistiques utilisateurs réussie");
        res.json(stats);
    } catch (err) {
        console.error("❌ Erreur SQL :", err);
        return res.status(500).json({ error: "Erreur interne du serveur." });
    }
});

module.exports = router;
