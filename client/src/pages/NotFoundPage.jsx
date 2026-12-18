import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[#F5F2EB] text-[#18181B] flex items-center justify-center p-6">
      <div className="dp-card max-w-md w-full p-8 text-center">
        <div className="w-11 h-11 rounded-md bg-[#EEEAE1] border border-[#D6D3D1] text-[#1D4ED8] flex items-center justify-center mx-auto mb-4">
          <Compass className="w-5 h-5" />
        </div>
        <p className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">404 Error</p>
        <h1 className="text-2xl font-bold mt-2 text-[#18181B]">Page not found</h1>
        <p className="text-sm text-[#71717A] mt-2 leading-relaxed">
          The monitoring view or resource you requested does not exist or has been moved.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            to="/"
            className="dp-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm"
          >
            <Home className="w-4 h-4" />
            Return to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
