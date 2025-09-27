-- phpMyAdmin SQL Dump
-- version 5.2.2
-- https://www.phpmyadmin.net/
--
-- Hôte : 127.0.0.1:3306
-- Généré le : mar. 23 sep. 2025 à 07:36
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
-- Structure de la table `Centre_Votes`
--

CREATE TABLE `Centre_Votes` (
  `id` varchar(50) NOT NULL,
  `location_id` varchar(36) NOT NULL,
  `department` varchar(30) NOT NULL,
  `name` varchar(255) NOT NULL,
  `address` text NOT NULL,
  `total_stations` int(11) DEFAULT 0,
  `registered_voters` int(11) DEFAULT 0,
  `status` enum('active','inactive','pending') DEFAULT 'pending',
  `latitude` decimal(10,8) DEFAULT NULL,
  `longitude` decimal(11,8) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `created_by` varchar(50) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Index pour les tables déchargées
--

--
-- Index pour la table `Centre_Votes`
--
ALTER TABLE `Centre_Votes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_location_id` (`location_id`),
  ADD KEY `idx_status` (`status`),
  ADD KEY `idx_name` (`name`),
  ADD KEY `idx_coordinates` (`latitude`,`longitude`);

--
-- Contraintes pour les tables déchargées
--

--
-- Contraintes pour la table `Centre_Votes`
--
ALTER TABLE `Centre_Votes`
  ADD CONSTRAINT `Centre_Votes_ibfk_1` FOREIGN KEY (`location_id`) REFERENCES `locations` (`id`) ON UPDATE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
