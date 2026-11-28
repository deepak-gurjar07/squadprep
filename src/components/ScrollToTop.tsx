import { useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

export default function ScrollToTop() {
  const { pathname, hash, key } = useLocation();
  const navType = useNavigationType();

  useEffect(() => {
    if (hash) return;
    if (navType === 'POP') return;
    window.scrollTo(0, 0);
  }, [pathname, hash, key, navType]);

  return null;
}
