import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import SEO from '@/components/SEO';

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    // Log non-existent route access if needed for analytics, 
    // but user requested to remove unnecessary console logs.
  }, [location.pathname]);

  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center bg-background px-4 text-center">
      <SEO
        title="Page Not Found"
        description="The page you are looking for does not exist on SquadPrep. Return to base to continue your preparation."
        noIndex
      />
      <div className="space-y-6 max-w-md w-full">
        {/* Animated 404 Illustration placeholder */}
        <div className="relative mx-auto h-40 w-40 sm:h-52 sm:w-52">
          <div className="absolute inset-0 animate-pulse rounded-full bg-primary/20" />
          <div className="absolute inset-4 animate-bounce rounded-full bg-primary/40 shadow-xl" style={{ animationDuration: '3s' }} />
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-6xl sm:text-7xl font-extrabold text-primary drop-shadow-md">
              404
            </span>
          </div>
        </div>
        
        <div className="space-y-3">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
            Mission Failed: 404
          </h1>
          <p className="text-base sm:text-lg text-muted-foreground">
            The coordinates you provided are invalid. The requested asset has been relocated or doesn't exist. Let's return to base.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4">
          <Link 
            to="/" 
            className="group relative inline-flex h-12 w-full sm:w-auto items-center justify-center overflow-hidden rounded-md bg-primary px-8 font-medium text-primary-foreground shadow-sm transition-all duration-300 hover:bg-primary/90 hover:ring-2 hover:ring-primary/50 hover:ring-offset-2"
          >
            <span className="absolute right-0 -mt-12 h-32 w-8 translate-x-12 rotate-12 transform bg-white/20 transition-all duration-1000 ease-out group-hover:-translate-x-40" />
            <span className="flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-arrow-left transition-transform group-hover:-translate-x-1"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>
              Return to Base
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
