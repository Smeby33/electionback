-- phpMyAdmin SQL Dump
-- version 5.2.2
-- https://www.phpmyadmin.net/
--
-- Hôte : 127.0.0.1:3306
-- Généré le : mer. 24 sep. 2025 à 18:40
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
-- Structure de la table `Bureaux_Votes`
--

CREATE TABLE `Bureaux_Votes` (
  `id` varchar(50) NOT NULL,
  `centre_id` varchar(50) NOT NULL,
  `name` varchar(255) NOT NULL,
  `registered_voters` int(11) DEFAULT 0,
  `status` enum('active','inactive','pending') DEFAULT 'pending',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `created_by` varchar(50) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Index pour les tables déchargées
--

--
-- Index pour la table `Bureaux_Votes`
--
ALTER TABLE `Bureaux_Votes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_centre_id` (`centre_id`),
  ADD KEY `idx_status` (`status`),
  ADD KEY `fk_bureau_creator` (`created_by`);

--
-- Contraintes pour les tables déchargées
--

--
-- Contraintes pour la table `Bureaux_Votes`
--
ALTER TABLE `Bureaux_Votes`
  ADD CONSTRAINT `fk_bureau_centre` FOREIGN KEY (`centre_id`) REFERENCES `Centre_Votes` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `fk_bureau_creator` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
