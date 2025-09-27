const express = require('express');
const app = express();
const cors = require('cors');
const dotenv = require('dotenv');
const db = require('./db');
const userRoutes = require('./routes/userRoutes');
const electionsRoutes = require('./routes/electionsRoutes');
const candidatesRoutes = require('./routes/candidatesRoutes');
const centrevoteRoutes = require('./routes/centrevoteRoutes');
const intervenantRoutes = require('./routes/intervenantRoutes');
const resultatsRoutes = require('./routes/resultatsRoutes');
const commissionRoutes = require('./routes/commissionRoutes');
const bureauxvoteRoutes = require('./routes/BureauxvoteRoutes');
const usersessionsRoutes = require('./routes/usersessionsRoutes');
const commentRoutes = require('./routes/CommentRoutes');
const representantRoutes = require('./routes/representantRoutes');
const locationsRoutes = require('./routes/locationsRoutes');
dotenv.config();
app.use((req, res, next) => {
    console.log(`🌍 Nouvelle requête : ${req.method} ${req.url}`);
    next();
});

app.use(express.json());
app.use(cors({
    origin: ['http://localhost:5173', 'https://gestion-lectorale.vercel.app']
}));


 

// Utilisation des routes
app.use('/users', userRoutes);
// app.use('/admins', adminRoutes);
app.use('/elections', electionsRoutes);
app.use('/intervenants', intervenantRoutes);
app.use('/centrevotes', centrevoteRoutes);
app.use('/commissions', commissionRoutes);
app.use('/resultats', resultatsRoutes);
app.use('/bureauxvotes', bureauxvoteRoutes);
app.use('/usersessions', usersessionsRoutes);
app.use('/comments', commentRoutes);
app.use('/candidates', candidatesRoutes);
app.use('/representants', representantRoutes);
app.use('/locations', locationsRoutes);

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`🚀 Serveur démarré sur http://localhost:${PORT}`);
});
