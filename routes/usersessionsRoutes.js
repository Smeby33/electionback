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

// 📌 Créer/Enregistrer une session avec token Firebase
router.post('/createSession', async (req, res) => {
    const { user_id, firebase_id_token, device_info, remember_me = false } = req.body;
    console.log(`🔐 [${req.requestId}] DÉBUT - Création session Firebase pour utilisateur: ${user_id}`);
    
    if (!user_id || !firebase_id_token) {
        console.log(`❌ [${req.requestId}] CRÉATION ÉCHEC - Champs requis manquants`);
        return res.status(400).json({ 
            error: "user_id et firebase_id_token sont requis",
            requestId: req.requestId
        });
    }

    try {
        // Vérifier que l'utilisateur existe
        console.log(`📊 [${req.requestId}] Vérification existence utilisateur: ${user_id}`);
        const [userExists] = await db.query('SELECT id, name, email FROM users WHERE id = ? AND status = "active"', [user_id]);
        
        if (userExists.length === 0) {
            console.log(`❌ [${req.requestId}] Utilisateur non trouvé ou inactif: ${user_id}`);
            return res.status(404).json({ 
                error: "Utilisateur non trouvé ou inactif",
                requestId: req.requestId
            });
        }

        const user = userExists[0];
        const sessionId = generateCustomId();
        
        // Durée de session basée sur "remember me"
        const expirationHours = remember_me ? 24 * 30 : 24; // 30 jours ou 24h
        
        console.log(`📝 [${req.requestId}] Création session - Durée: ${expirationHours}h`);
        
        // Nettoyer les sessions expirées de cet utilisateur
        await db.query('DELETE FROM user_sessions WHERE user_id = ? AND expires_at <= NOW()', [user_id]);
        
        // Créer la nouvelle session
        await db.query(`
            INSERT INTO user_sessions (id, user_id, session_token, ip_address, user_agent, expires_at)
            VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR))
        `, [
            sessionId, 
            user_id, 
            firebase_id_token,
            req.ip || req.connection.remoteAddress, 
            req.headers['user-agent'] || 'Unknown',
            expirationHours
        ]);
        
        console.log(`✅ [${req.requestId}] Session Firebase créée: ${sessionId} pour ${user.name}`);
        
        res.status(201).json({ 
            success: true,
            session_id: sessionId,
            user: {
                id: user.id,
                name: user.name,
                email: user.email
            },
            expires_in_hours: expirationHours,
            message: "Session Firebase créée avec succès",
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR création session:`, {
            user_id: user_id,
            message: error.message,
            code: error.code,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        if (error.code === 'ER_DUP_ENTRY') {
            res.status(409).json({ 
                error: "Session déjà existante pour ce token",
                requestId: req.requestId
            });
        } else {
            res.status(500).json({ 
                error: "Erreur lors de la création de session",
                requestId: req.requestId
            });
        }
    }
});

// 📌 Valider une session Firebase
router.get('/validateSession/:firebase_token', async (req, res) => {
    const { firebase_token } = req.params;
    console.log(`🔍 [${req.requestId}] DÉBUT - Validation session Firebase: ${firebase_token.substring(0, 20)}...`);
    
    try {
        const startTime = Date.now();
        const query = `
            SELECT 
                s.id as session_id, s.user_id, s.ip_address, s.user_agent, s.expires_at, s.created_at,
                u.name, u.email, u.role, u.status, u.email_verified, u.last_login,
                l.name as location_name, l.code as location_code, l.type as location_type
            FROM user_sessions s
            JOIN users u ON s.user_id = u.id
            LEFT JOIN locations l ON u.location_id = l.id
            WHERE s.session_token = ? AND s.expires_at > NOW() AND u.status = 'active'
            LIMIT 1
        `;
        
        const [sessions] = await db.query(query, [firebase_token]);
        const queryTime = Date.now() - startTime;
        
        console.log(`📊 [${req.requestId}] Validation en ${queryTime}ms - Résultat:`, {
            found: sessions.length > 0,
            session_valid: sessions.length > 0 ? true : false
        });
        
        if (sessions.length === 0) {
            console.log(`⚠️ [${req.requestId}] Session invalide, expirée ou utilisateur inactif`);
            return res.status(401).json({ 
                error: 'Session Firebase invalide, expirée ou utilisateur inactif',
                requestId: req.requestId
            });
        }
        
        const session = sessions[0];
        
        // Mettre à jour la dernière activité (optionnel - prolonger la session)
        await db.query(`
            UPDATE user_sessions 
            SET expires_at = DATE_ADD(NOW(), INTERVAL 24 HOUR) 
            WHERE session_token = ?
        `, [firebase_token]);
        
        console.log(`✅ [${req.requestId}] Session valide pour: ${session.name} (${session.email})`);
        
        res.json({ 
            valid: true, 
            session: {
                id: session.session_id,
                created_at: session.created_at,
                expires_at: session.expires_at,
                ip_address: session.ip_address
            },
            user: {
                id: session.user_id,
                name: session.name,
                email: session.email,
                role: session.role,
                email_verified: session.email_verified,
                last_login: session.last_login,
                location: {
                    name: session.location_name,
                    code: session.location_code,
                    type: session.location_type
                }
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR validation session:`, {
            firebase_token: firebase_token.substring(0, 20) + '...',
            message: error.message,
            code: error.code,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur lors de la validation de session',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer toutes les sessions d'un utilisateur
router.get('/user/:user_id/sessions', async (req, res) => {
    const { user_id } = req.params;
    const { include_expired = false } = req.query;
    console.log(`📊 [${req.requestId}] DÉBUT - Récupération sessions utilisateur: ${user_id}`);
    
    try {
        const whereClause = include_expired === 'true' 
            ? 'WHERE user_id = ?' 
            : 'WHERE user_id = ? AND expires_at > NOW()';
        
        const query = `
            SELECT 
                id, ip_address, user_agent, expires_at, created_at,
                CASE 
                    WHEN expires_at > NOW() THEN 'active'
                    ELSE 'expired'
                END as status
            FROM user_sessions 
            ${whereClause}
            ORDER BY created_at DESC
        `;
        
        const [sessions] = await db.query(query, [user_id]);
        
        console.log(`✅ [${req.requestId}] ${sessions.length} sessions trouvées pour utilisateur ${user_id}`);
        
        const stats = {
            total: sessions.length,
            active: sessions.filter(s => s.status === 'active').length,
            expired: sessions.filter(s => s.status === 'expired').length
        };
        
        res.json({ 
            sessions: sessions,
            stats: stats,
            user_id: user_id,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération sessions:`, error);
        res.status(500).json({ 
            error: 'Erreur lors de la récupération des sessions',
            requestId: req.requestId
        });
    }
});

// 📌 Déconnexion - Supprimer une session spécifique
router.delete('/logout/:firebase_token', async (req, res) => {
    const { firebase_token } = req.params;
    console.log(`🚪 [${req.requestId}] DÉBUT - Déconnexion session: ${firebase_token.substring(0, 20)}...`);
    
    try {
        // Récupérer les infos de la session avant suppression
        const [sessionInfo] = await db.query(`
            SELECT s.id, u.name, u.email 
            FROM user_sessions s
            JOIN users u ON s.user_id = u.id 
            WHERE s.session_token = ?
        `, [firebase_token]);
        
        const [result] = await db.query('DELETE FROM user_sessions WHERE session_token = ?', [firebase_token]);
        
        if (result.affectedRows === 0) {
            console.log(`⚠️ [${req.requestId}] Session non trouvée pour suppression`);
            return res.status(404).json({ 
                error: 'Session non trouvée',
                requestId: req.requestId
            });
        }
        
        const userInfo = sessionInfo.length > 0 ? sessionInfo[0] : null;
        console.log(`✅ [${req.requestId}] Déconnexion réussie${userInfo ? ` pour ${userInfo.name}` : ''}`);
        
        res.json({ 
            success: true,
            message: 'Déconnexion Firebase réussie',
            user: userInfo ? { name: userInfo.name, email: userInfo.email } : null,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR déconnexion:`, error);
        res.status(500).json({ 
            error: 'Erreur lors de la déconnexion',
            requestId: req.requestId
        });
    }
});

// 📌 Déconnexion globale - Supprimer toutes les sessions d'un utilisateur
router.delete('/user/:user_id/logout-all', async (req, res) => {
    const { user_id } = req.params;
    console.log(`🚪 [${req.requestId}] DÉBUT - Déconnexion globale utilisateur: ${user_id}`);
    
    try {
        // Compter les sessions avant suppression
        const [countResult] = await db.query('SELECT COUNT(*) as count FROM user_sessions WHERE user_id = ?', [user_id]);
        const sessionCount = countResult[0].count;
        
        // Supprimer toutes les sessions de l'utilisateur
        const [result] = await db.query('DELETE FROM user_sessions WHERE user_id = ?', [user_id]);
        
        console.log(`✅ [${req.requestId}] ${result.affectedRows} sessions supprimées sur ${sessionCount} pour utilisateur ${user_id}`);
        
        res.json({ 
            success: true,
            message: 'Toutes les sessions ont été supprimées',
            deleted_sessions: result.affectedRows,
            user_id: user_id,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR déconnexion globale:`, error);
        res.status(500).json({ 
            error: 'Erreur lors de la déconnexion globale',
            requestId: req.requestId
        });
    }
});

// 📌 Nettoyage des sessions expirées (maintenance)
router.delete('/cleanup-expired', async (req, res) => {
    console.log(`🧹 [${req.requestId}] DÉBUT - Nettoyage sessions expirées`);
    
    try {
        // Compter les sessions expirées avant suppression
        const [countResult] = await db.query('SELECT COUNT(*) as count FROM user_sessions WHERE expires_at <= NOW()');
        const expiredCount = countResult[0].count;
        
        // Supprimer les sessions expirées
        const [result] = await db.query('DELETE FROM user_sessions WHERE expires_at <= NOW()');
        
        console.log(`✅ [${req.requestId}] Nettoyage terminé: ${result.affectedRows} sessions expirées supprimées`);
        
        res.json({ 
            success: true,
            message: 'Nettoyage des sessions expirées terminé',
            expired_found: expiredCount,
            deleted_sessions: result.affectedRows,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR nettoyage:`, error);
        res.status(500).json({ 
            error: 'Erreur lors du nettoyage des sessions',
            requestId: req.requestId
        });
    }
});

// 📌 Statistiques des sessions
router.get('/stats', async (req, res) => {
    console.log(`📊 [${req.requestId}] DÉBUT - Récupération statistiques sessions`);
    
    try {
        const queries = [
            'SELECT COUNT(*) as total FROM user_sessions',
            'SELECT COUNT(*) as active FROM user_sessions WHERE expires_at > NOW()',
            'SELECT COUNT(*) as expired FROM user_sessions WHERE expires_at <= NOW()',
            'SELECT COUNT(DISTINCT user_id) as unique_users FROM user_sessions WHERE expires_at > NOW()',
            `SELECT 
                DATE(created_at) as date, 
                COUNT(*) as sessions_created 
             FROM user_sessions 
             WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
             GROUP BY DATE(created_at) 
             ORDER BY date DESC`
        ];

        const [total] = await db.query(queries[0]);
        const [active] = await db.query(queries[1]);
        const [expired] = await db.query(queries[2]);
        const [uniqueUsers] = await db.query(queries[3]);
        const [dailyStats] = await db.query(queries[4]);

        const stats = {
            total_sessions: total[0].total,
            active_sessions: active[0].active,
            expired_sessions: expired[0].expired,
            unique_active_users: uniqueUsers[0].unique_users,
            daily_stats: dailyStats
        };

        console.log(`✅ [${req.requestId}] Statistiques récupérées:`, {
            total: stats.total_sessions,
            active: stats.active_sessions,
            users: stats.unique_active_users
        });

        res.json({ 
            stats: stats,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR statistiques:`, error);
        res.status(500).json({ 
            error: 'Erreur lors de la récupération des statistiques',
            requestId: req.requestId
        });
    }
});

// 📌 Mettre à jour la dernière connexion d'un utilisateur
router.patch('/updateLastLogin/:id', async (req, res) => {
    const userId = req.params.id;
    console.log(`🔄 [${req.requestId}] DÉBUT - Mise à jour last_login pour utilisateur: ${userId}`);
    
    try {
        const startTime = Date.now();
        
        // Vérifier que l'utilisateur existe d'abord
        console.log(`📊 [${req.requestId}] Vérification existence utilisateur: ${userId}`);
        const [userExists] = await db.query('SELECT id, name, email FROM users WHERE id = ?', [userId]);
        
        if (userExists.length === 0) {
            console.log(`❌ [${req.requestId}] Utilisateur non trouvé: ${userId}`);
            return res.status(404).json({ 
                error: 'Utilisateur non trouvé',
                user_id: userId,
                requestId: req.requestId
            });
        }
        
        const user = userExists[0];
        console.log(`👤 [${req.requestId}] Utilisateur trouvé: ${user.name} (${user.email})`);
        
        // Mettre à jour le last_login
        console.log(`🔄 [${req.requestId}] Mise à jour last_login en cours...`);
        const [result] = await db.query('UPDATE users SET last_login = NOW() WHERE id = ?', [userId]);
        const queryTime = Date.now() - startTime;
        
        if (result.affectedRows === 0) {
            console.log(`⚠️ [${req.requestId}] Aucune ligne affectée lors de la mise à jour`);
            return res.status(400).json({ 
                error: 'Impossible de mettre à jour last_login',
                user_id: userId,
                requestId: req.requestId
            });
        }
        
        console.log(`✅ [${req.requestId}] last_login mis à jour en ${queryTime}ms pour: ${user.name}`);
        
        res.json({ 
            success: true,
            message: 'last_login mis à jour avec succès',
            user: {
                id: user.id,
                name: user.name,
                email: user.email
            },
            updated_at: new Date().toISOString(),
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR mise à jour last_login:`, {
            user_id: userId,
            message: error.message,
            code: error.code,
            stack: error.stack.split('\n').slice(0, 3)
        });
        
        res.status(500).json({ 
            error: 'Erreur serveur lors de la mise à jour',
            user_id: userId,
            requestId: req.requestId
        });
    }
});

// 📌 Middleware pour authentification Firebase (à utiliser dans d'autres routes)
const authenticateFirebaseToken = async (req, res, next) => {
    const token = req.headers.authorization?.split(' ')[1]; // Bearer TOKEN
    
    console.log(`🔐 [${req.requestId || 'NO-ID'}] Middleware auth - Token: ${token ? 'PRÉSENT' : 'ABSENT'}`);
    
    if (!token) {
        return res.status(401).json({ 
            error: 'Token Firebase requis dans Authorization header',
            format: 'Bearer <firebase_token>'
        });
    }
    
    try {
        const [sessions] = await db.query(`
            SELECT s.*, u.* 
            FROM user_sessions s
            JOIN users u ON s.user_id = u.id
            WHERE s.session_token = ? AND s.expires_at > NOW() AND u.status = 'active'
            LIMIT 1
        `, [token]);
        
        if (sessions.length === 0) {
            console.log(`❌ [${req.requestId || 'NO-ID'}] Middleware auth - Session invalide ou expirée`);
            return res.status(401).json({ error: 'Session expirée ou invalide' });
        }
        
        req.user = sessions[0]; // Ajouter l'utilisateur à la requête
        req.session = {
            id: sessions[0].id,
            firebase_token: token,
            expires_at: sessions[0].expires_at
        };
        
        console.log(`✅ [${req.requestId || 'NO-ID'}] Middleware auth - Utilisateur authentifié: ${sessions[0].name}`);
        next();
        
    } catch (error) {
        console.error('❌ Erreur middleware auth:', error);
        res.status(500).json({ error: 'Erreur de validation du token' });
    }
};

// 📌 Route de test pour l'authentification
router.get('/test-auth', authenticateFirebaseToken, (req, res) => {
    res.json({ 
        message: 'Authentification réussie !', 
        user: {
            id: req.user.user_id,
            name: req.user.name,
            email: req.user.email,
            role: req.user.role
        },
        session: req.session,
        requestId: req.requestId
    });
});


module.exports = router;
