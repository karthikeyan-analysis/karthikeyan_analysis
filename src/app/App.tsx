import { RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { AuthProvider } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { PublicAuthProvider } from './context/PublicAuthContext';
import { router } from './routes';

export default function App() {
  return (
    <AuthProvider>
      <DataProvider>
        <PublicAuthProvider>
          <RouterProvider router={router} />
          <Toaster richColors position="top-right" />
        </PublicAuthProvider>
      </DataProvider>
    </AuthProvider>
  );
}
