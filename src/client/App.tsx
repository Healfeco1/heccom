import { AppRouter } from './core/router/AppRouter';
import { ThemeProvider } from './core/theme/ThemeProvider';

export function App() {
  return (
    <ThemeProvider>
      <AppRouter />
    </ThemeProvider>
  );
}

export default App;
