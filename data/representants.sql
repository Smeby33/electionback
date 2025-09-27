-- phpMyAdmin SQL Dump
-- version 5.2.2
-- https://www.phpmyadmin.net/
--
-- Hôte : 127.0.0.1:3306
-- Généré le : ven. 26 sep. 2025 à 15:34
-- Version du serveur : 11.8.3-MariaDB-log
-- Version de PHP : 7.2.34

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Base de données : `u929681960_Essaie`
--

-- --------------------------------------------------------

--
-- Structure de la table `representants`
--

CREATE TABLE `representants` (
  `id` varchar(36) NOT NULL,
  `nom` varchar(255) NOT NULL,
  `candidat_id` varchar(36) NOT NULL,
  `bureau_vote_id` varchar(36) NOT NULL,
  `type` enum('titulaire','suppleant') NOT NULL DEFAULT 'titulaire',
  `statut` enum('affecte','en_attente','confirme','absent') NOT NULL DEFAULT 'en_attente',
  `telephone` varchar(20) DEFAULT NULL,
  `date_affectation` datetime NOT NULL DEFAULT current_timestamp(),
  `observations` text DEFAULT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Index pour les tables déchargées
--

--
-- Index pour la table `representants`
--
ALTER TABLE `representants`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_titulaire_par_bureau` (`candidat_id`,`bureau_vote_id`,`type`),
  ADD KEY `bureau_vote_id` (`bureau_vote_id`);

--
-- Contraintes pour les tables déchargées
--

--
-- Contraintes pour la table `representants`
--
ALTER TABLE `representants`
  ADD CONSTRAINT `representants_ibfk_1` FOREIGN KEY (`candidat_id`) REFERENCES `candidates` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `representants_ibfk_2` FOREIGN KEY (`bureau_vote_id`) REFERENCES `Bureaux_Votes` (`id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
