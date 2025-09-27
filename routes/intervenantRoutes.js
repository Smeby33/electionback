const express = require('express');
const bcrypt = require('bcrypt');
const db = require('../db');

const router = express.Router();

// Ajouter un intervenant avec génération automatique de l'id (2 lettres + 3 chiffres)
router.post('/ajouter', async (req, res) => {
    let { id, fullName, email, phoneUser, photoProfile, proprioId, companyName, type } = req.body;
    console.log("🚀 Requête POST /ajouter reçue :", req.body);
    
    if (!fullName || !email || !proprioId || !type) {
        console.log("❌ Champs obligatoires manquants");
        return res.status(400).json({ error: "Champs obligatoires manquants" });
    }

    // Générer un id si non fourni : 2 lettres aléatoires + 3 chiffres aléatoires
    if (!id) {
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const randomLetters = letters.charAt(Math.floor(Math.random() * 26)) + letters.charAt(Math.floor(Math.random() * 26));
        const randomNumbers = Math.floor(100 + Math.random() * 900); // 3 chiffres
        id = randomLetters + randomNumbers;
        console.log("📝 ID généré automatiquement :", id);
    }

    try {
        const sql = `INSERT INTO intervenant (id, fullName, email, phoneUser, photoProfile, proprioId, companyName, type)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`;
        const values = [
            id,
            fullName,
            email,
            phoneUser || null,
            photoProfile || null,
            proprioId,
            companyName || null,
            type
        ];
        console.log("📝 Requête SQL :", sql);
        console.log("📝 Valeurs :", values);
        await db.query(sql, values);
        console.log("✅ Intervenant ajouté avec succès :", id);
        res.status(201).json({ message: "Intervenant ajouté avec succès", id });
    } catch (err) {
        console.error("❌ Erreur lors de l'ajout :", err);
        res.status(500).json({ error: "Erreur lors de l'ajout", details: err.message });
    }
});

// Modifier partiellement un intervenant, y compris son id (pour update on cascade)
router.patch('/modifier/:id', async (req, res) => {
    const oldId = req.params.id;
    const fields = req.body;
    console.log("🔄 Requête PATCH /modifier reçue pour ID :", oldId);
    console.log("📝 Champs à modifier :", fields);
    
    if (Object.keys(fields).length === 0) {
        console.log("❌ Aucune donnée à mettre à jour");
        return res.status(400).json({ error: "Aucune donnée à mettre à jour." });
    }

    // Liste des champs autorisés dans la table intervenant
    const allowedFields = ['id', 'fullName', 'email', 'phoneUser', 'photoProfile', 'proprioId', 'companyName', 'type'];
    
    let setClause = '';
    let values = [];
    
    for (const key in fields) {
        // Vérifier si le champ est autorisé
        if (allowedFields.includes(key)) {
            if (setClause !== '') setClause += ', ';
            setClause += `${key} = ?`;
            values.push(fields[key]);
        } else {
            console.log(`⚠️ Champ ignoré (n'existe pas dans la table): ${key}`);
        }
    }

    // Si aucun champ valide n'a été trouvé après filtrage
    if (values.length === 0) {
        console.log("❌ Aucun champ valide à mettre à jour");
        return res.status(400).json({ error: "Aucun champ valide à mettre à jour." });
    }

    values.push(oldId);
    const sql = `UPDATE intervenant SET ${setClause} WHERE id = ?`;
    console.log("📝 Requête SQL :", sql);
    console.log("📝 Valeurs :", values);
    
    try {
        const [result] = await db.query(sql, values);
        console.log("📊 Résultat SQL :", result);
        if (result.affectedRows === 0) {
            console.log("❌ Intervenant non trouvé pour l'ID :", oldId);
            return res.status(404).json({ error: "Intervenant non trouvé." });
        }
        console.log("✅ Intervenant mis à jour avec succès");
        res.json({ message: "Intervenant mis à jour avec succès" });
    } catch (err) {
        console.error("❌ Erreur lors de la mise à jour :", err);
        res.status(500).json({ error: "Erreur lors de la mise à jour", details: err.message });
    }
});

// Modifier partiellement un intervenant par son email
router.patch('/modifierParEmail/:email', async (req, res) => {
    const { email } = req.params;
    const fields = req.body;
    console.log("🔄 PATCH /modifierParEmail/", email);
    console.log("Champs à modifier :", fields);

    if (Object.keys(fields).length === 0) {
        console.log("❌ Aucun champ à mettre à jour");
        return res.status(400).json({ error: "Aucune donnée à mettre à jour." });
    }
    let setClause = '';
    let values = [];
    for (const key in fields) {
        if (setClause !== '') setClause += ', ';
        setClause += `${key} = ?`;
        values.push(fields[key]);
    }
    values.push(email);
    const sql = `UPDATE intervenant SET ${setClause} WHERE email = ?`;
    console.log("📝 Requête SQL :", sql);
    console.log("📝 Valeurs :", values);

    try {
        const [result] = await db.query(sql, values);
        console.log("Résultat SQL :", result);
        if (result.affectedRows === 0) {
            console.log("❌ Intervenant non trouvé pour l'email :", email);
            return res.status(404).json({ error: "Intervenant non trouvé." });
        }
        console.log("✅ Intervenant mis à jour avec succès");
        res.json({ message: "Intervenant mis à jour avec succès" });
    } catch (err) {
        console.error("❌ Erreur lors de la mise à jour :", err);
        res.status(500).json({ error: "Erreur lors de la mise à jour", details: err.message });
    }
});

// Récupérer un intervenant par son ID
router.get('/recuperer/:id', async (req, res) => {
    const { id } = req.params;
    console.log("🔍 Requête GET /recuperer reçue pour ID :", id);
    
    try {
        const [rows] = await db.query('SELECT * FROM intervenant WHERE id = ?', [id]);
        console.log("📊 Résultat de la requête :", rows.length, "ligne(s) trouvée(s)");
        if (rows.length === 0) {
            console.log("❌ Intervenant non trouvé pour l'ID :", id);
            return res.status(404).json({ error: "Intervenant non trouvé" });
        }
        console.log("✅ Intervenant récupéré avec succès :", rows[0]);
        res.json(rows[0]);
    } catch (err) {
        console.error("❌ Erreur lors de la récupération :", err);
        res.status(500).json({ error: "Erreur lors de la récupération", details: err.message });
    }
});

// Vérifier l'existence d'un intervenant par email
router.get('/existe/:email', async (req, res) => {
    const { email } = req.params;
    console.log("🔍 Requête GET /existe reçue pour email :", email);
    
    try {
        const [rows] = await db.query('SELECT id FROM intervenant WHERE email = ?', [email]);
        const existe = rows.length > 0;
        console.log("📊 Résultat de vérification :", existe ? "Trouvé" : "Non trouvé");
        if (existe) {
            console.log("✅ Intervenant trouvé avec ID :", rows[0].id);
        }
        res.json({ existe });
    } catch (err) {
        console.error("❌ Erreur lors de la vérification :", err);
        res.status(500).json({ error: "Erreur lors de la vérification", details: err.message });
    }
});

// Supprimer un intervenant
router.delete('/supprimer/:id', async (req, res) => {
    const { id } = req.params;
    console.log("🗑️ Requête DELETE /supprimer reçue pour ID :", id);
    
    try {
        const [result] = await db.query('DELETE FROM intervenant WHERE id = ?', [id]);
        console.log("📊 Résultat de la suppression :", result);
        if (result.affectedRows === 0) {
            console.log("❌ Intervenant non trouvé pour suppression, ID :", id);
            return res.status(404).json({ error: "Intervenant non trouvé" });
        }
        console.log("✅ Intervenant supprimé avec succès, ID :", id);
        res.json({ message: "Intervenant supprimé avec succès" });
    } catch (err) {
        console.error("❌ Erreur lors de la suppression :", err);
        res.status(500).json({ error: "Erreur lors de la suppression", details: err.message });
    }
});

// Récupérer tous les intervenants d'un proprio
router.get('/tout/:proprioId', async (req, res) => {
    const { proprioId } = req.params;
    console.log("🔍 Requête GET /tout reçue pour proprioId :", proprioId);
    
    try {
        const [rows] = await db.query('SELECT * FROM intervenant WHERE proprioId = ?', [proprioId]);
        console.log("📊 Nombre d'intervenants trouvés :", rows.length);
        console.log("✅ Intervenants récupérés avec succès");
        res.json(rows);
    } catch (err) {
        console.error("❌ Erreur lors de la récupération :", err);
        res.status(500).json({ error: "Erreur lors de la récupération", details: err.message });
    }
});



module.exports = router;
