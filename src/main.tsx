import { render } from 'preact';
import './ui/theme.css';
import './ui/components.css';
import './sheet/sheet.css';
import { App } from './app/App';
import { start } from './app/state';

render(<App />, document.getElementById('app')!);
void start();
