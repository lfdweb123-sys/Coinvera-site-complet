'use client';
import { useParams } from 'next/navigation';
import Room from '@/components/calls/Room';
export default function Page() { const { id } = useParams<{ id: string }>(); return <Room key={id} id={decodeURIComponent(id)} />; }
