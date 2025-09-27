-- phpMyAdmin SQL Dump
-- version 5.2.2
-- https://www.phpmyadmin.net/
--
-- Hôte : 127.0.0.1:3306
-- Généré le : jeu. 18 sep. 2025 à 06:15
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
-- Structure de la table `locations`
--

CREATE TABLE `locations` (
  `id` varchar(36) NOT NULL,
  `code` varchar(10) NOT NULL,
  `name` varchar(100) NOT NULL,
  `type` enum('country','province','region','department') NOT NULL,
  `parent_id` varchar(36) DEFAULT NULL,
  `status` enum('active','inactive') DEFAULT 'active',
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `locations`
--

INSERT INTO `locations` (`id`, `code`, `name`, `type`, `parent_id`, `status`, `created_at`, `updated_at`) VALUES
('01234567-89ab-cdef-0123-456789abcdef', 'GAB', 'Gabon', 'country', NULL, 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49'),
('11111111-1111-1111-1111-111111111111', 'EST', 'Estuaire', 'province', '01234567-89ab-cdef-0123-456789abcdef', 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49'),
('22222222-2222-2222-2222-222222222222', 'HGO', 'Haut-Ogooué', 'province', '01234567-89ab-cdef-0123-456789abcdef', 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49'),
('33333333-3333-3333-3333-333333333333', 'MGO', 'Moyen-Ogooué', 'province', '01234567-89ab-cdef-0123-456789abcdef', 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49'),
('44444444-4444-4444-4444-444444444444', 'NGO', 'Ngounié', 'province', '01234567-89ab-cdef-0123-456789abcdef', 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49'),
('55555555-5555-5555-5555-555555555555', 'NYA', 'Nyanga', 'province', '01234567-89ab-cdef-0123-456789abcdef', 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49'),
('66666666-6666-6666-6666-666666666666', 'OGI', 'Ogooué-Ivindo', 'province', '01234567-89ab-cdef-0123-456789abcdef', 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49'),
('77777777-7777-7777-7777-777777777777', 'OGL', 'Ogooué-Lolo', 'province', '01234567-89ab-cdef-0123-456789abcdef', 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49'),
('88888888-8888-8888-8888-888888888888', 'OGM', 'Ogooué-Maritime', 'province', '01234567-89ab-cdef-0123-456789abcdef', 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49'),
('99999999-9999-9999-9999-999999999999', 'WOL', 'Woleu-Ntem', 'province', '01234567-89ab-cdef-0123-456789abcdef', 'active', '2025-09-18 06:13:49', '2025-09-18 06:13:49');

--
-- Index pour les tables déchargées
--

--
-- Index pour la table `locations`
--
ALTER TABLE `locations`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `code` (`code`),
  ADD KEY `fk_locations_parent` (`parent_id`),
  ADD KEY `idx_locations_type` (`type`),
  ADD KEY `idx_locations_code` (`code`);

--
-- Contraintes pour les tables déchargées
--

--
-- Contraintes pour la table `locations`
--
ALTER TABLE `locations`
  ADD CONSTRAINT `fk_locations_parent` FOREIGN KEY (`parent_id`) REFERENCES `locations` (`id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
