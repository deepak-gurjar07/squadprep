import { useAuth } from '@/context/AuthContext';

interface Props {
  children: React.ReactNode;
}

/**
 * In the offline-first open-source edition, every user has an instant local
 * profile stored in IndexedDB with zero login wall.
 */
export default function ProtectedRoute({ children }: Props) {
  const { loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center">
        <p className="text-muted-foreground text-sm">Loading local workspace...</p>
      </div>
    );
  }

  return <>{children}</>;
}
