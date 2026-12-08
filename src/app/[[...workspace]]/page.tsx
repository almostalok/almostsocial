import Workspace from '../../web/main';

// Render per request so Next can apply the server's script nonce.
export const dynamic = 'force-dynamic';

export default async function WorkspacePage({ params }: { params: Promise<{ workspace?: string[] }> }) {
  const { workspace = [] } = await params;
  return <Workspace initialPath={'/' + workspace.map(encodeURIComponent).join('/')} />;
}
