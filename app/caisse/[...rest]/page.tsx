import { notFound } from 'next/navigation';
// Toute adresse inconnue de la caisse affiche la page 404 de la caisse, pas celle du site principal.
export default function P() { notFound(); }
