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
-- Structure de la table `resultats_vote`
--

CREATE TABLE `resultats_vote` (
  `id` varchar(36) NOT NULL,
  `bureau_vote_id` varchar(36) NOT NULL,
  `election_id` varchar(36) DEFAULT NULL,
  `total_votants` int(11) NOT NULL DEFAULT 0,
  `bulletins_blancs` int(11) NOT NULL DEFAULT 0,
  `suffrages_exprimes` int(11) GENERATED ALWAYS AS (`total_votants` - `bulletins_blancs`) STORED,
  `observations` text DEFAULT NULL,
  `statut` enum('en_attente','recu','valide','rejete') DEFAULT 'en_attente',
  `saisi_par` varchar(36) DEFAULT NULL,
  `valide_par` varchar(36) DEFAULT NULL,
  `date_saisie` datetime DEFAULT current_timestamp(),
  `date_validation` datetime DEFAULT NULL,
  `created_at` datetime DEFAULT current_timestamp(),
  `updated_at` datetime DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Déchargement des données de la table `resultats_vote`
--

INSERT INTO `resultats_vote` (`id`, `bureau_vote_id`, `election_id`, `total_votants`, `bulletins_blancs`, `observations`, `statut`, `saisi_par`, `valide_par`, `date_saisie`, `date_validation`, `created_at`, `updated_at`) VALUES
('OYIxlnNGf', 'Wz08ip32c', 'wgGiLxZqQ', 15, 3, NULL, 'en_attente', '6f0zAtyYOGUtfuLYxWG6DqKQqIw2', NULL, '2025-09-27 17:19:15', NULL, '2025-09-27 17:19:15', '2025-09-27 17:19:15');

--
-- Index pour les tables déchargées
--

--
-- Index pour la table `resultats_vote`
--
ALTER TABLE `resultats_vote`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_resultat_bureau` (`bureau_vote_id`),
  ADD KEY `saisi_par` (`saisi_par`),
  ADD KEY `valide_par` (`valide_par`),
  ADD KEY `election_id` (`election_id`);

--
-- Contraintes pour les tables déchargées
--

--
-- Contraintes pour la table `resultats_vote`
--
ALTER TABLE `resultats_vote`
  ADD CONSTRAINT `resultats_vote_ibfk_1` FOREIGN KEY (`bureau_vote_id`) REFERENCES `Bureaux_Votes` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `resultats_vote_ibfk_2` FOREIGN KEY (`saisi_par`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `resultats_vote_ibfk_3` FOREIGN KEY (`valide_par`) REFERENCES `users` (`id`),
  ADD CONSTRAINT `resultats_vote_ibfk_election` FOREIGN KEY (`election_id`) REFERENCES `elections` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
