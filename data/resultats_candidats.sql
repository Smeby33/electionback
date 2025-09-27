-- phpMyAdmin SQL Dump
-- version 5.2.2
-- https://www.phpmyadmin.net/
--
-- Hôte : 127.0.0.1:3306
-- Généré le : sam. 27 sep. 2025 à 17:20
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
-- Structure de la table `resultats_candidats`
--

CREATE TABLE `resultats_candidats` (
  `id` varchar(36) NOT NULL,
  `resultat_vote_id` varchar(36) NOT NULL,
  `candidat_id` varchar(36) NOT NULL,
  `voix_obtenues` int(11) NOT NULL DEFAULT 0,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `resultats_candidats`
--

INSERT INTO `resultats_candidats` (`id`, `resultat_vote_id`, `candidat_id`, `voix_obtenues`, `created_at`, `updated_at`) VALUES
('6dxOX7aix', 'OYIxlnNGf', '0viXjYvKe', 3, '2025-09-27 17:19:16', '2025-09-27 17:19:16'),
('O06QELniS', 'OYIxlnNGf', 'rffWjcDaS', 5, '2025-09-27 17:19:16', '2025-09-27 17:19:16'),
('R57E4t1i1', 'OYIxlnNGf', 'oNtiQV5Ak', 3, '2025-09-27 17:19:16', '2025-09-27 17:19:16');

--
-- Index pour les tables déchargées
--

--
-- Index pour la table `resultats_candidats`
--
ALTER TABLE `resultats_candidats`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_candidat_resultat` (`resultat_vote_id`,`candidat_id`),
  ADD KEY `candidat_id` (`candidat_id`);

--
-- Contraintes pour les tables déchargées
--

--
-- Contraintes pour la table `resultats_candidats`
--
ALTER TABLE `resultats_candidats`
  ADD CONSTRAINT `resultats_candidats_ibfk_1` FOREIGN KEY (`resultat_vote_id`) REFERENCES `resultats_vote` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `resultats_candidats_ibfk_2` FOREIGN KEY (`candidat_id`) REFERENCES `candidates` (`id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
