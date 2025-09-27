const express = require('express');
const db = require('../db');
const router = express.Router();

// Fonction pour générer un ID personnalisé
function generateCustomId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < 9; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

// 📌 Récupérer tous les candidats
router.get('/recuperertout', async (req, res) => {
    try {
        const { election_id, position, status, party } = req.query;
        
        let query = `
            SELECT c.*, e.designation as election_designation, e.date as election_date, u.name as created_by_name 
            FROM candidates c
            LEFT JOIN elections e ON c.election_id = e.id
            LEFT JOIN users u ON c.created_by = u.id
            WHERE 1=1
        `;
        const queryParams = [];

        if (election_id) {
            query += ' AND c.election_id = ?';
            queryParams.push(election_id);
        }
        if (position) {
            query += ' AND c.position = ?';
            queryParams.push(position);
        }
        if (status) {
            query += ' AND c.status = ?';
            queryParams.push(status);
        }
        if (party) {
            query += ' AND c.party LIKE ?';
            queryParams.push(`%${party}%`);
        }

        query += ' ORDER BY c.created_at DESC';

        const [results] = await db.query(query, queryParams);
        console.log(`✅ Candidats récupérés: ${results.length}`);
        
        res.json({
            success: true,
            data: results,
            count: results.length
        });
        
    } catch (error) {
        console.error('❌ Erreur récupération candidats:', error.message);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// 📌 Récupérer un candidat par ID
router.get('/recuperer/:id', async (req, res) => {
    try {
        const candidateId = req.params.id;
        
        const query = `
            SELECT c.*, e.designation as election_designation, e.date as election_date, u.name as created_by_name 
            FROM candidates c
            LEFT JOIN elections e ON c.election_id = e.id
            LEFT JOIN users u ON c.created_by = u.id
            WHERE c.id = ?
        `;

        const [results] = await db.query(query, [candidateId]);
        
        if (results.length === 0) {
            return res.status(404).json({ error: 'Candidat non trouvé' });
        }
        
        res.json({
            success: true,
            data: results[0]
        });
        
    } catch (error) {
        console.error('❌ Erreur récupération candidat:', error.message);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// 📌 Créer un candidat
router.post('/creer-un-candidat', async (req, res) => {
    try {
        const { name, party, position, election_id, image_url, description, created_by, votes } = req.body;
        
        // 📥 Log des données reçues
        console.log('📥 [Backend] Données reçues:', {
            votes_received: votes,
            votes_type: typeof votes,
            votes_value: votes,
            all_body: req.body
        });
        
        // Validation des champs requis
        if (!name || !party || !position || !election_id || !created_by) {
            return res.status(400).json({ 
                error: 'Les champs name, party, position, election_id et created_by sont requis'
            });
        }

        // Validation votes
        if (votes !== undefined && (typeof votes !== 'number' || votes < 0)) {
            return res.status(400).json({ 
                error: 'Le nombre de votes doit être un nombre positif ou zéro'
            });
        }

        // Validation de la position
        const validPositions = ['Président', 'Député', 'Député adjoint', 'Maire', 'Conseiller', 'Sénateur'];
        if (!validPositions.includes(position)) {
            return res.status(400).json({ 
                error: 'Position invalide. Positions valides: ' + validPositions.join(', ')
            });
        }

        // Vérifier que l'utilisateur créateur existe
        const [userExists] = await db.query('SELECT id FROM users WHERE id = ?', [created_by]);
        if (userExists.length === 0) {
            return res.status(404).json({ error: 'Utilisateur créateur non trouvé' });
        }

        // Vérifier que l'élection existe
        const [electionExists] = await db.query('SELECT id FROM elections WHERE id = ?', [election_id]);
        if (electionExists.length === 0) {
            return res.status(404).json({ error: 'Élection non trouvée' });
        }

        // Vérifier l'unicité (nom + élection)
        const [duplicateCheck] = await db.query(
            'SELECT id FROM candidates WHERE name = ? AND election_id = ?', 
            [name, election_id]
        );
        if (duplicateCheck.length > 0) {
            return res.status(409).json({ 
                error: 'Un candidat avec ce nom existe déjà pour cette élection'
            });
        }

        // Créer le candidat
        const candidateId = generateCustomId();
        const insertQuery = `
            INSERT INTO candidates (id, name, party, position, election_id, image_url, description, status, created_by, votes) 
            VALUES (?, ?, ?, ?, ?, ?, ?, 'actif', ?, ?)
        `;
        
        // 📊 Log des paramètres pour INSERT
        const insertParams = [
            candidateId, name, party, position, election_id, 
            image_url || null, description || null, created_by, votes || 0
        ];
        
        console.log('📊 [Backend] Paramètres pour INSERT:', insertParams);
        console.log('📊 [Backend] Détail des paramètres:', {
            candidateId: candidateId,
            name: name,
            party: party,
            position: position,
            election_id: election_id,
            image_url: image_url || null,
            description: description || null,
            created_by: created_by,
            votes: votes || 0,
            votes_final_type: typeof (votes || 0),
            votes_final_value: votes || 0
        });
        
        await db.query(insertQuery, insertParams);
        
        console.log(`✅ Candidat créé: ${name} (${candidateId}) avec ${votes || 0} votes`);
        
        res.status(201).json({
            success: true,
            message: 'Candidat créé avec succès',
            candidateId: candidateId,
            data: {
                id: candidateId,
                name, party, position, election_id,
                image_url, description,
                status: 'actif',
                created_by,
                votes: votes || 0
            }
        });
        
    } catch (error) {
        console.error('❌ Erreur création candidat:', error.message);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// 📌 Modifier un candidat
router.patch('/mettre-a-jour/un-candidat/:id', async (req, res) => {
    try {
        const candidateId = req.params.id;
        const { name, party, position, image_url, description, status, votes } = req.body;

        // Vérifier que le candidat existe
        const [candidateExists] = await db.query('SELECT * FROM candidates WHERE id = ?', [candidateId]);
        if (candidateExists.length === 0) {
            return res.status(404).json({ error: 'Candidat non trouvé' });
        }

        // Validation de la position si fournie
        if (position) {
            const validPositions = ['Président', 'Député', 'Député adjoint', 'Maire', 'Conseiller', 'Sénateur'];
            if (!validPositions.includes(position)) {
                return res.status(400).json({ 
                    error: 'Position invalide. Positions valides: ' + validPositions.join(', ')
                });
            }
        }

        // Validation du statut si fourni
        if (status) {
            const validStatuses = ['actif', 'retiré', 'disqualifié'];
            if (!validStatuses.includes(status)) {
                return res.status(400).json({ 
                    error: 'Statut invalide. Statuts valides: ' + validStatuses.join(', ')
                });
            }
        }

        // Validation votes
        if (votes !== undefined && (typeof votes !== 'number' || votes < 0)) {
            return res.status(400).json({ 
                error: 'Le nombre de votes doit être un nombre positif ou zéro'
            });
        }

        // Construire la mise à jour dynamique
        const updateFields = [];
        const updateValues = [];

        if (name) { updateFields.push('name = ?'); updateValues.push(name); }
        if (party) { updateFields.push('party = ?'); updateValues.push(party); }
        if (position) { updateFields.push('position = ?'); updateValues.push(position); }
        if (image_url !== undefined) { updateFields.push('image_url = ?'); updateValues.push(image_url); }
        if (description !== undefined) { updateFields.push('description = ?'); updateValues.push(description); }
        if (status) { updateFields.push('status = ?'); updateValues.push(status); }
        if (votes !== undefined) { updateFields.push('votes = ?'); updateValues.push(votes); }

        if (updateFields.length === 0) {
            return res.status(400).json({ error: 'Aucun champ à mettre à jour' });
        }

        // Vérifier l'unicité si le nom change
        if (name && name !== candidateExists[0].name) {
            const [uniqueCheck] = await db.query(
                'SELECT id FROM candidates WHERE name = ? AND election_id = ? AND id != ?',
                [name, candidateExists[0].election_id, candidateId]
            );
            if (uniqueCheck.length > 0) {
                return res.status(409).json({ 
                    error: 'Un candidat avec ce nom existe déjà pour cette élection'
                });
            }
        }

        // Effectuer la mise à jour
        updateValues.push(candidateId);
        const updateQuery = `UPDATE candidates SET ${updateFields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
        
        await db.query(updateQuery, updateValues);
        
        console.log(`✅ Candidat modifié: ${candidateId}`);
        res.json({
            success: true,
            message: 'Candidat mis à jour avec succès'
        });
        
    } catch (error) {
        console.error('❌ Erreur modification candidat:', error.message);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// 📌 Supprimer un candidat
router.delete('/supprimer-un-candidat/:id', async (req, res) => {
    try {
        const candidateId = req.params.id;

        const [result] = await db.query('DELETE FROM candidates WHERE id = ?', [candidateId]);
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Candidat non trouvé' });
        }
        
        console.log(`✅ Candidat supprimé: ${candidateId}`);
        res.json({
            success: true,
            message: 'Candidat supprimé avec succès'
        });
        
    } catch (error) {
        console.error('❌ Erreur suppression candidat:', error.message);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// 📌 Statistiques par élection
router.get('/election/statistics/:election_id', async (req, res) => {
    try {
        const electionId = req.params.election_id;
        
        const query = `
            SELECT 
                COUNT(*) as total_candidates,
                COUNT(CASE WHEN status = 'actif' THEN 1 END) as active_candidates,
                COUNT(CASE WHEN status = 'retiré' THEN 1 END) as withdrawn_candidates,
                COUNT(CASE WHEN status = 'disqualifié' THEN 1 END) as disqualified_candidates,
                SUM(votes) as total_votes,
                AVG(votes) as average_votes
            FROM candidates 
            WHERE election_id = ?
        `;

        const [results] = await db.query(query, [electionId]);
        
        res.json({
            success: true,
            data: results[0]
        });
        
    } catch (error) {
        console.error('❌ Erreur statistiques:', error.message);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// 📌 Candidats par position
router.get('/position/:position', async (req, res) => {
    try {
        const position = req.params.position;
        
        const validPositions = ['Président', 'Député', 'Député adjoint', 'Maire', 'Conseiller', 'Sénateur'];
        if (!validPositions.includes(position)) {
            return res.status(400).json({ 
                error: 'Position invalide. Positions valides: ' + validPositions.join(', ')
            });
        }

        const query = `
            SELECT c.*, e.designation as election_designation, e.date as election_date 
            FROM candidates c
            LEFT JOIN elections e ON c.election_id = e.id
            WHERE c.position = ?
            ORDER BY c.name
        `;

        const [results] = await db.query(query, [position]);
        
        res.json({
            success: true,
            data: results,
            count: results.length
        });
        
    } catch (error) {
        console.error('❌ Erreur candidats par position:', error.message);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

// 📌 Mettre à jour les votes
router.patch('/mettreajour/votes/:id', async (req, res) => {
    try {
        const candidateId = req.params.id;
        const { votes } = req.body;

        if (typeof votes !== 'number' || votes < 0) {
            return res.status(400).json({ 
                error: 'Le nombre de votes doit être un nombre positif ou zéro'
            });
        }

        const [result] = await db.query(
            'UPDATE candidates SET votes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            [votes, candidateId]
        );
        
        if (result.affectedRows === 0) {
            return res.status(404).json({ error: 'Candidat non trouvé' });
        }
        
        console.log(`✅ Votes mis à jour: ${candidateId} (${votes} votes)`);
        res.json({
            success: true,
            message: 'Votes mis à jour avec succès',
            votes: votes
        });
        
    } catch (error) {
        console.error('❌ Erreur mise à jour votes:', error.message);
        res.status(500).json({ error: 'Erreur serveur' });
    }
});

module.exports = router;
