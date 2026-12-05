import '@fontsource-variable/inter';
import './styles/app.css';
import { createRoot } from 'react-dom/client';
import { parseMe } from './api/me';
import { applyTokens } from './styles/tokens';
import { Workspace } from './Workspace';
applyTokens(document.documentElement);
const me = parseMe({
  id: 'a',
  email: 'a@example.test',
  firstName: 'Made',
  lastName: 'Up',
  mustChangePassword: false,
  organizations: [{ id: 'o', name: 'Example organization', role: 'admin' }],
});
const root = document.getElementById('root');
if (root && me) createRoot(root).render(<Workspace me={me} onSignOut={() => undefined} />);
