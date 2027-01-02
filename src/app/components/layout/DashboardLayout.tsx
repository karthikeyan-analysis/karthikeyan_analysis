import { ReactNode, useState } from "react";
import { Outlet } from "react-router";
import Sidebar from "./Sidebar";
import Header from "./Header";
import BrandBanner from "../ka/BrandBanner";
import { useAuth } from "../../context/AuthContext";

interface DashboardLayoutProps {
  children?: ReactNode;
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { user } = useAuth();

  return (
    <div className="flex h-screen bg-gradient-to-br from-slate-50 via-slate-50 to-indigo-50/30">
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header onMenuClick={() => setIsSidebarOpen(true)} />

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 md:p-6 lg:p-8">
          {user?.role === "admin" && (
            <div className="mb-4">
              <BrandBanner />
            </div>
          )}
          {children || <Outlet />}
        </main>
      </div>
    </div>
  );
}
