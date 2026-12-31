'use client';
import { useParams } from 'next/navigation';
import FormationDossier from '@/components/formation/Dossier';
export default function Page() { const { id } = useParams<{ id: string }>(); return <FormationDossier key={id} id={decodeURIComponent(id)} />; }
