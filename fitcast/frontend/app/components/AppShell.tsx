import SiteHeader from './SiteHeader';

export default function AppShell({ children }: { children: React.ReactNode }) {
  return <div className="site"><SiteHeader />{children}</div>;
}
