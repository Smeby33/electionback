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
🗳️  [${timestamp}] NOUVELLE REQUÊTE RÉSULTATS - ${req.requestId}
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
✅ [${endTimestamp}] RÉPONSE RÉSULTATS - ${req.requestId}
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
// 📌 ROUTES GESTION RÉSULTATS DE VOTE
// ========================================

// 📌 Créer un résultat de vote avec les résultats des candidats
router.post('/creer', async (req, res) => {
    const connection = await db.getConnection();
    
    try {
        await connection.beginTransaction();
        
        const { 
            bureau_vote_id,
            election_id,
            total_votants,
            bulletins_blancs,
            observations,
            saisi_par,
            resultats_candidats // Array: [{candidat_id: "abc", voix_obtenues: 123}, ...]
        } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Création résultat de vote`);
        console.log(`📥 [${req.requestId}] Données reçues:`, { 
            bureau_vote_id, election_id, total_votants, bulletins_blancs,
            candidats_count: resultats_candidats ? resultats_candidats.length : 0
        });
        
        // Validation des champs obligatoires
        if (!bureau_vote_id || !election_id || total_votants === undefined || !saisi_par) {
            await connection.rollback();
            return res.status(400).json({ 
                error: 'Les champs bureau_vote_id, election_id, total_votants et saisi_par sont requis',
                requestId: req.requestId
            });
        }

        // Validation des nombres
        if (total_votants < 0 || (bulletins_blancs && bulletins_blancs < 0)) {
            await connection.rollback();
            return res.status(400).json({ 
                error: 'Les nombres de votes ne peuvent pas être négatifs',
                requestId: req.requestId
            });
        }

        // Vérifier que le bureau de vote existe
        const [bureauExists] = await connection.query('SELECT id, name FROM Bureaux_Votes WHERE id = ?', [bureau_vote_id]);
        if (bureauExists.length === 0) {
            await connection.rollback();
            return res.status(404).json({ 
                error: 'Bureau de vote non trouvé',
                requestId: req.requestId
            });
        }

        // Vérifier que l'utilisateur saisissant existe
        const [userExists] = await connection.query('SELECT id, name FROM users WHERE id = ?', [saisi_par]);
        if (userExists.length === 0) {
            await connection.rollback();
            return res.status(404).json({ 
                error: 'Utilisateur saisissant non trouvé',
                requestId: req.requestId
            });
        }

        // Vérifier que l'élection existe (maintenant obligatoire)
        const [electionExists] = await connection.query('SELECT id, designation FROM elections WHERE id = ?', [election_id]);
        if (electionExists.length === 0) {
            await connection.rollback();
            return res.status(404).json({ 
                error: 'Élection non trouvée',
                requestId: req.requestId
            });
        }
        console.log(`✅ [${req.requestId}] Élection trouvée: ${electionExists[0].designation}`);

        // Vérifier qu'aucun résultat n'existe déjà pour ce bureau + cette élection
        const [existingResult] = await connection.query(
            'SELECT id FROM resultats_vote WHERE bureau_vote_id = ? AND election_id = ?', 
            [bureau_vote_id, election_id]
        );
        if (existingResult.length > 0) {
            await connection.rollback();
            return res.status(409).json({ 
                error: 'Un résultat existe déjà pour ce bureau dans cette élection',
                requestId: req.requestId
            });
        }

        // Calculer et valider la cohérence des votes (SANS bulletins_nuls)
        const suffrages_exprimes = total_votants - (bulletins_blancs || 0);
        if (suffrages_exprimes < 0) {
            await connection.rollback();
            return res.status(400).json({ 
                error: 'Le nombre de bulletins blancs ne peut pas dépasser le total des votants',
                requestId: req.requestId
            });
        }

        // Générer un ID unique pour le résultat
        const resultatId = generateCustomId();

        // Insérer le résultat principal (avec election_id)
        const insertResultQuery = `
            INSERT INTO resultats_vote (
                id, bureau_vote_id, election_id, total_votants, bulletins_blancs, 
                observations, saisi_par, statut
            ) 
            VALUES (?, ?, ?, ?, ?, ?, ?, 'en_attente')
        `;
        
        await connection.query(insertResultQuery, [
            resultatId, bureau_vote_id, election_id, total_votants, bulletins_blancs || 0, 
            observations || null, saisi_par
        ]);

        console.log(`✅ [${req.requestId}] Résultat principal créé: ${resultatId}`);

        // Insérer les résultats des candidats si fournis
        let candidatsInseres = 0;
        let totalVoixCandidats = 0;

        if (resultats_candidats && Array.isArray(resultats_candidats) && resultats_candidats.length > 0) {
            for (const resultatCandidat of resultats_candidats) {
                const { candidat_id, voix_obtenues } = resultatCandidat;
                
                if (!candidat_id || voix_obtenues === undefined) {
                    console.log(`⚠️ [${req.requestId}] Résultat candidat ignoré - données incomplètes:`, resultatCandidat);
                    continue;
                }

                if (voix_obtenues < 0) {
                    await connection.rollback();
                    return res.status(400).json({ 
                        error: `Le nombre de voix pour le candidat ${candidat_id} ne peut pas être négatif`,
                        requestId: req.requestId
                    });
                }

                // Vérifier que le candidat existe
                const [candidatExists] = await connection.query('SELECT id, name FROM candidates WHERE id = ?', [candidat_id]);
                if (candidatExists.length === 0) {
                    console.log(`⚠️ [${req.requestId}] Candidat non trouvé, ignoré: ${candidat_id}`);
                    continue;
                }

                const resultatCandidatId = generateCustomId();
                const insertCandidatQuery = `
                    INSERT INTO resultats_candidats (
                        id, resultat_vote_id, candidat_id, voix_obtenues
                    ) 
                    VALUES (?, ?, ?, ?)
                `;
                
                await connection.query(insertCandidatQuery, [
                    resultatCandidatId, resultatId, candidat_id, voix_obtenues
                ]);

                totalVoixCandidats += voix_obtenues;
                candidatsInseres++;
                
                console.log(`✅ [${req.requestId}] Résultat candidat inséré: ${candidatExists[0].name} (${voix_obtenues} voix)`);
            }
        }

        // Validation de la cohérence des votes
        if (candidatsInseres > 0 && totalVoixCandidats > suffrages_exprimes) {
            await connection.rollback();
            return res.status(400).json({ 
                error: `Le total des voix des candidats (${totalVoixCandidats}) dépasse les suffrages exprimés (${suffrages_exprimes})`,
                requestId: req.requestId
            });
        }

        await connection.commit();

        // Récupérer le résultat complet créé
        const selectQuery = `
            SELECT rv.*, 
                   bv.name as bureau_name,
                   cv.name as centre_name,
                   us.name as saisi_par_name
            FROM resultats_vote rv
            LEFT JOIN Bureaux_Votes bv ON rv.bureau_vote_id = bv.id
            LEFT JOIN Centre_Votes cv ON bv.centre_id = cv.id
            LEFT JOIN users us ON rv.saisi_par = us.id
            WHERE rv.id = ?
        `;
        const [resultatDetails] = await connection.query(selectQuery, [resultatId]);

        console.log(`✅ [${req.requestId}] Résultat de vote créé avec succès: ${resultatId} (${candidatsInseres} candidats)`);
        
        res.status(201).json({
            success: true,
            message: 'Résultat de vote créé avec succès',
            id: resultatId,
            resultat: resultatDetails[0],
            candidats_inseres: candidatsInseres,
            total_voix_candidats: totalVoixCandidats,
            validation: {
                suffrages_exprimes: suffrages_exprimes,
                coherence: candidatsInseres === 0 ? 'NON VÉRIFIÉE' : (totalVoixCandidats <= suffrages_exprimes ? 'OK' : 'ERREUR')
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        await connection.rollback();
        console.error(`❌ [${req.requestId}] ERREUR création résultat:`, {
            message: error.message,
            code: error.code,
            sqlState: error.sqlState
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la création du résultat',
            requestId: req.requestId
        });
    } finally {
        connection.release();
    }
});

// 📌 Récupérer tous les résultats avec filtres ET résultats des candidats
router.get('/recuperer-tout', async (req, res) => {
    try {
        const { statut, bureau_vote_id, centre_id, saisi_par, election_id, limit, include_candidats } = req.query;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération de tous les résultats`);
        console.log(`📥 [${req.requestId}] Filtres:`, { statut, bureau_vote_id, centre_id, saisi_par, election_id, limit, include_candidats });
        
        let query = `
            SELECT rv.*, 
                   bv.name as bureau_name, bv.registered_voters,
                   cv.name as centre_name, cv.address as centre_address,
                   us.name as saisi_par_name,
                   uv.name as valide_par_name,
                   (SELECT COUNT(*) FROM resultats_candidats rc WHERE rc.resultat_vote_id = rv.id) as candidats_count,
                   (SELECT SUM(rc.voix_obtenues) FROM resultats_candidats rc WHERE rc.resultat_vote_id = rv.id) as total_voix_candidats
            FROM resultats_vote rv
            LEFT JOIN Bureaux_Votes bv ON rv.bureau_vote_id = bv.id
            LEFT JOIN Centre_Votes cv ON bv.centre_id = cv.id
            LEFT JOIN users us ON rv.saisi_par = us.id
            LEFT JOIN users uv ON rv.valide_par = uv.id
            WHERE 1=1
        `;
        const queryParams = [];

        if (statut) {
            query += ' AND rv.statut = ?';
            queryParams.push(statut);
        }
        
        if (bureau_vote_id) {
            query += ' AND rv.bureau_vote_id = ?';
            queryParams.push(bureau_vote_id);
        }

        if (centre_id) {
            query += ' AND bv.centre_id = ?';
            queryParams.push(centre_id);
        }

        if (saisi_par) {
            query += ' AND rv.saisi_par = ?';
            queryParams.push(saisi_par);
        }

        if (election_id) {
            query += ' AND rv.election_id = ?';
            queryParams.push(election_id);
        }

        query += ' ORDER BY rv.date_saisie DESC';

        if (limit && !isNaN(parseInt(limit))) {
            query += ' LIMIT ?';
            queryParams.push(parseInt(limit));
        }

        const [results] = await db.query(query, queryParams);
        console.log(`✅ [${req.requestId}] ${results.length} résultats récupérés`);

        // ✅ Récupérer les résultats des candidats si demandé
        if (include_candidats === 'true' && results.length > 0) {
            console.log(`🔍 [${req.requestId}] Récupération des résultats candidats pour ${results.length} résultats`);
            
            // Récupérer tous les résultats candidats en une seule requête
            const resultatsIds = results.map(r => r.id);
            const placeholders = resultatsIds.map(() => '?').join(',');
            
            const candidatsQuery = `
                SELECT rc.*, 
                       c.name as candidat_name, 
                       c.party as candidat_party,
                       c.position as candidat_position
                FROM resultats_candidats rc
                LEFT JOIN candidates c ON rc.candidat_id = c.id
                WHERE rc.resultat_vote_id IN (${placeholders})
                ORDER BY rc.resultat_vote_id, rc.voix_obtenues DESC
            `;
            
            const [candidatsResults] = await db.query(candidatsQuery, resultatsIds);
            
            // Grouper les candidats par résultat_vote_id
            const candidatsGrouped = candidatsResults.reduce((acc, candidat) => {
                if (!acc[candidat.resultat_vote_id]) {
                    acc[candidat.resultat_vote_id] = [];
                }
                acc[candidat.resultat_vote_id].push(candidat);
                return acc;
            }, {});
            
            // Ajouter les candidats à chaque résultat
            results.forEach(resultat => {
                resultat.candidats = candidatsGrouped[resultat.id] || [];
                
                // Calculer des statistiques additionnelles
                if (resultat.candidats.length > 0) {
                    resultat.statistiques = {
                        candidat_gagnant: resultat.candidats[0], // Premier = plus de voix
                        total_voix_candidats_detaille: resultat.candidats.reduce((sum, c) => sum + c.voix_obtenues, 0),
                        repartition_voix: resultat.candidats.map(c => ({
                            candidat: c.candidat_name,
                            voix: c.voix_obtenues,
                            pourcentage: resultat.suffrages_exprimes > 0 ? 
                                ((c.voix_obtenues / resultat.suffrages_exprimes) * 100).toFixed(2) + '%' : 'N/A'
                        }))
                    };
                }
            });
            
            console.log(`✅ [${req.requestId}] ${candidatsResults.length} résultats candidats ajoutés`);
        }
        
        res.json({
            success: true,
            message: 'Résultats récupérés avec succès',
            data: results,
            count: results.length,
            filters: { statut, bureau_vote_id, centre_id, saisi_par, election_id, limit },
            include_candidats: include_candidats === 'true',
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération résultats:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer un résultat par ID avec détails des candidats
router.get('/recuperer/:id', async (req, res) => {
    try {
        const resultatId = req.params.id;
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération résultat ID: ${resultatId}`);
        
        const resultatQuery = `
            SELECT rv.*, 
                   bv.name as bureau_name, bv.registered_voters,
                   cv.name as centre_name, cv.address as centre_address,
                   us.name as saisi_par_name,
                   uv.name as valide_par_name
            FROM resultats_vote rv
            LEFT JOIN Bureaux_Votes bv ON rv.bureau_vote_id = bv.id
            LEFT JOIN Centre_Votes cv ON bv.centre_id = cv.id
            LEFT JOIN users us ON rv.saisi_par = us.id
            LEFT JOIN users uv ON rv.valide_par = uv.id
            WHERE rv.id = ?
        `;
        
        const candidatsQuery = `
            SELECT rc.*, c.name as candidat_name, c.party as candidat_party
            FROM resultats_candidats rc
            LEFT JOIN candidates c ON rc.candidat_id = c.id
            WHERE rc.resultat_vote_id = ?
            ORDER BY rc.voix_obtenues DESC
        `;
        
        const [resultatResults] = await db.query(resultatQuery, [resultatId]);
        
        if (resultatResults.length === 0) {
            console.log(`❌ [${req.requestId}] Résultat non trouvé: ${resultatId}`);
            return res.status(404).json({ 
                error: 'Résultat non trouvé',
                requestId: req.requestId
            });
        }

        const [candidatsResults] = await db.query(candidatsQuery, [resultatId]);

        const resultat = resultatResults[0];
        resultat.candidats = candidatsResults;

        // Calculer les statistiques
        const totalVoixCandidats = candidatsResults.reduce((sum, candidat) => sum + candidat.voix_obtenues, 0);
        const participationRate = resultat.registered_voters ? ((resultat.total_votants / resultat.registered_voters) * 100).toFixed(2) : null;

        resultat.statistiques = {
            total_voix_candidats: totalVoixCandidats,
            taux_participation: participationRate ? `${participationRate}%` : 'N/A',
            coherence_votes: totalVoixCandidats <= resultat.suffrages_exprimes
        };

        console.log(`✅ [${req.requestId}] Résultat trouvé avec ${candidatsResults.length} candidats`);
        
        res.json({
            success: true,
            message: 'Résultat récupéré avec succès',
            data: resultat,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération résultat:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Récupérer les résultats par bureau de vote
router.get('/bureau/:bureauId', async (req, res) => {
    try {
        const bureauId = req.params.bureauId;
        const { include_candidats } = req.query;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Récupération résultats pour bureau: ${bureauId}`);
        
        const selectQuery = `
            SELECT rv.*, 
                   bv.name as bureau_name, bv.registered_voters,
                   cv.name as centre_name, cv.address as centre_address,
                   us.name as saisi_par_name,
                   uv.name as valide_par_name,
                   (SELECT COUNT(*) FROM resultats_candidats rc WHERE rc.resultat_vote_id = rv.id) as candidats_count,
                   (SELECT SUM(rc.voix_obtenues) FROM resultats_candidats rc WHERE rc.resultat_vote_id = rv.id) as total_voix_candidats
            FROM resultats_vote rv
            LEFT JOIN Bureaux_Votes bv ON rv.bureau_vote_id = bv.id
            LEFT JOIN Centre_Votes cv ON bv.centre_id = cv.id
            LEFT JOIN users us ON rv.saisi_par = us.id
            LEFT JOIN users uv ON rv.valide_par = uv.id
            WHERE rv.bureau_vote_id = ?
        `;
        
        const [results] = await db.query(selectQuery, [bureauId]);
        
        console.log(`✅ [${req.requestId}] ${results.length} résultats trouvés pour le bureau`);

        // ✅ NOUVEAU : Récupérer les détails des candidats si demandé
        if (include_candidats === 'true' && results.length > 0) {
            console.log(`🔍 [${req.requestId}] Récupération des candidats pour ${results.length} résultats du bureau`);
            
            // Récupérer tous les résultats candidats pour ce bureau
            const resultatsIds = results.map(r => r.id);
            const placeholders = resultatsIds.map(() => '?').join(',');
            
            const candidatsQuery = `
                SELECT rc.id,
                       rc.resultat_vote_id,
                       rc.candidat_id,
                       rc.voix_obtenues,
                       rc.created_at,
                       rc.updated_at,
                       c.name as candidat_name, 
                       c.party as candidat_party,
                       c.position as candidat_position
                FROM resultats_candidats rc
                LEFT JOIN candidates c ON rc.candidat_id = c.id
                WHERE rc.resultat_vote_id IN (${placeholders})
                ORDER BY rc.resultat_vote_id, rc.voix_obtenues DESC
            `;
            
            const [candidatsResults] = await db.query(candidatsQuery, resultatsIds);
            
            // Grouper les candidats par résultat_vote_id
            const candidatsGrouped = candidatsResults.reduce((acc, candidat) => {
                if (!acc[candidat.resultat_vote_id]) {
                    acc[candidat.resultat_vote_id] = [];
                }
                acc[candidat.resultat_vote_id].push(candidat);
                return acc;
            }, {});
            
            // Ajouter les candidats à chaque résultat
            results.forEach(resultat => {
                resultat.candidats = candidatsGrouped[resultat.id] || [];
            });
            
            console.log(`✅ [${req.requestId}] ${candidatsResults.length} candidats ajoutés aux résultats`);
        }
        
        res.json({
            success: true,
            message: 'Résultats du bureau récupérés avec succès',
            data: results,
            count: results.length,
            bureauId: bureauId,
            include_candidats: include_candidats === 'true',
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR récupération résultats bureau:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Modifier le statut d'un résultat
router.patch('/modifier-statut/:id', async (req, res) => {
    try {
        const resultatId = req.params.id;
        const { statut, observations_modification } = req.body;
        
        console.log(`🚀 [${req.requestId}] DÉBUT - Modification statut résultat: ${resultatId}`);
        console.log(`📥 [${req.requestId}] Nouveau statut:`, { statut, observations_modification });
        
        // Validation du statut
        const validStatuts = ['en_attente', 'recu', 'valide', 'rejete'];
        if (!statut || !validStatuts.includes(statut)) {
            return res.status(400).json({ 
                error: 'Statut invalide. Statuts valides: ' + validStatuts.join(', '),
                requestId: req.requestId
            });
        }

        // Vérifier que le résultat existe
        const [resultatExists] = await db.query('SELECT * FROM resultats_vote WHERE id = ?', [resultatId]);
        if (resultatExists.length === 0) {
            return res.status(404).json({ 
                error: 'Résultat non trouvé',
                requestId: req.requestId
            });
        }

        const originalStatut = resultatExists[0].statut;

        // Construire la requête de mise à jour
        let updateQuery = 'UPDATE resultats_vote SET statut = ?, updated_at = CURRENT_TIMESTAMP';
        let params = [statut];

        if (observations_modification) {
            updateQuery += ', observations = CONCAT(COALESCE(observations, ""), ?)';
            params.push(`\nModification statut (${originalStatut} → ${statut}): ${observations_modification}`);
        }

        updateQuery += ' WHERE id = ?';
        params.push(resultatId);

        await db.query(updateQuery, params);

        console.log(`✅ [${req.requestId}] Statut modifié: ${originalStatut} → ${statut}`);
        
        res.json({
            success: true,
            message: 'Statut du résultat modifié avec succès',
            ancien_statut: originalStatut,
            nouveau_statut: statut,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR modification statut:`, {
            message: error.message,
            code: error.code
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la modification du statut',
            requestId: req.requestId
        });
    }
});

// 📌 Valider un résultat de vote
router.patch('/valider/:id', async (req, res) => {
    try {
        const resultatId = req.params.id;
        const { valide_par, observations_validation } = req.body;
        
        console.log(`🔍 [${req.requestId}] DÉBUT - Validation résultat: ${resultatId}`);
        
        if (!valide_par) {
            return res.status(400).json({ 
                error: 'Le champ valide_par est requis',
                requestId: req.requestId
            });
        }

        // Vérifier que le résultat existe
        const [resultatExists] = await db.query('SELECT * FROM resultats_vote WHERE id = ?', [resultatId]);
        if (resultatExists.length === 0) {
            return res.status(404).json({ 
                error: 'Résultat non trouvé',
                requestId: req.requestId
            });
        }

        const resultat = resultatExists[0];
        if (resultat.statut === 'valide') {
            return res.status(400).json({ 
                error: 'Ce résultat est déjà validé',
                requestId: req.requestId
            });
        }

        // Vérifier que l'utilisateur validant existe
        const [userExists] = await db.query('SELECT id, name FROM users WHERE id = ?', [valide_par]);
        if (userExists.length === 0) {
            return res.status(404).json({ 
                error: 'Utilisateur validant non trouvé',
                requestId: req.requestId
            });
        }

        // Mettre à jour le statut
        const updateQuery = `
            UPDATE resultats_vote 
            SET statut = 'valide', 
                valide_par = ?, 
                date_validation = CURRENT_TIMESTAMP,
                observations = CONCAT(COALESCE(observations, ''), ?, ' [Validé par: ', ?, ']')
            WHERE id = ?
        `;
        
        const observationsText = observations_validation ? `\nValidation: ${observations_validation}` : '';
        
        await db.query(updateQuery, [valide_par, observationsText, userExists[0].name, resultatId]);

        console.log(`✅ [${req.requestId}] Résultat validé par: ${userExists[0].name}`);
        
        res.json({
            success: true,
            message: 'Résultat validé avec succès',
            valide_par: userExists[0].name,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR validation résultat:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

// 📌 Supprimer un résultat (et ses candidats associés en cascade)
router.delete('/supprimer/:id', async (req, res) => {
    try {
        const resultatId = req.params.id;
        console.log(`🗑️ [${req.requestId}] DÉBUT - Suppression résultat: ${resultatId}`);

        // Vérifier que le résultat existe et récupérer ses informations
        const [resultatExists] = await db.query(`
            SELECT rv.*, bv.name as bureau_name
            FROM resultats_vote rv
            LEFT JOIN Bureaux_Votes bv ON rv.bureau_vote_id = bv.id
            WHERE rv.id = ?
        `, [resultatId]);
        
        if (resultatExists.length === 0) {
            console.log(`❌ [${req.requestId}] Résultat non trouvé: ${resultatId}`);
            return res.status(404).json({ 
                error: 'Résultat non trouvé',
                requestId: req.requestId
            });
        }

        const resultatInfo = resultatExists[0];

        // Compter les candidats associés avant suppression
        const [candidatsCount] = await db.query('SELECT COUNT(*) as count FROM resultats_candidats WHERE resultat_vote_id = ?', [resultatId]);

        console.log(`✅ [${req.requestId}] Résultat trouvé: ${resultatInfo.bureau_name} (${candidatsCount[0].count} candidats)`);

        // Effectuer la suppression (CASCADE supprimera automatiquement les candidats)
        const [result] = await db.query('DELETE FROM resultats_vote WHERE id = ?', [resultatId]);
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ 
                error: 'Résultat non trouvé',
                requestId: req.requestId
            });
        }
        
        console.log(`✅ [${req.requestId}] Résultat supprimé: ${resultatId} (+ ${candidatsCount[0].count} candidats)`);
        res.json({
            success: true,
            message: 'Résultat supprimé avec succès',
            deleted_resultat: {
                id: resultatId,
                bureau_name: resultatInfo.bureau_name,
                total_votants: resultatInfo.total_votants,
                candidats_supprimes: candidatsCount[0].count
            },
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR suppression résultat:`, {
            message: error.message,
            code: error.code
        });
        
        res.status(500).json({ 
            error: 'Erreur interne du serveur lors de la suppression du résultat',
            requestId: req.requestId
        });
    }
});

// 📌 Statistiques générales des résultats
router.get('/stats/general', async (req, res) => {
    try {
        console.log(`📊 [${req.requestId}] DÉBUT - Statistiques générales résultats`);
        
        const queries = [
            'SELECT COUNT(*) as total FROM resultats_vote',
            'SELECT statut, COUNT(*) as count FROM resultats_vote GROUP BY statut',
            'SELECT SUM(total_votants) as total_votants, SUM(bulletins_blancs) as total_blancs FROM resultats_vote WHERE statut = "valide"',
            'SELECT COUNT(*) as total_candidats_resultats FROM resultats_candidats',
            'SELECT SUM(voix_obtenues) as total_voix_candidats FROM resultats_candidats rc JOIN resultats_vote rv ON rc.resultat_vote_id = rv.id WHERE rv.statut = "valide"'
        ];

        const [totalResultats] = await db.query(queries[0]);
        const [byStatut] = await db.query(queries[1]);
        const [voteStats] = await db.query(queries[2]);
        const [candidatResultats] = await db.query(queries[3]);
        const [voixCandidats] = await db.query(queries[4]);

        const stats = {
            total_resultats: totalResultats[0].total,
            repartition_statut: byStatut.reduce((acc, item) => {
                acc[item.statut] = item.count;
                return acc;
            }, {}),
            votes_valides: {
                total_votants: voteStats[0].total_votants || 0,
                bulletins_blancs: voteStats[0].total_blancs || 0,
                suffrages_exprimes: (voteStats[0].total_votants || 0) - (voteStats[0].total_blancs || 0)
            },
            total_resultats_candidats: candidatResultats[0].total_candidats_resultats,
            total_voix_candidats: voixCandidats[0].total_voix_candidats || 0
        };

        console.log(`✅ [${req.requestId}] Statistiques générées`);
        
        res.json({
            success: true,
            message: 'Statistiques récupérées avec succès',
            data: stats,
            requestId: req.requestId
        });
        
    } catch (error) {
        console.error(`❌ [${req.requestId}] ERREUR statistiques:`, error.message);
        res.status(500).json({ 
            error: 'Erreur interne du serveur',
            requestId: req.requestId
        });
    }
});

module.exports = router;
