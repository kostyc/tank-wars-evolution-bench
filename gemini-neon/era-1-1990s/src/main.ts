import './ui/dos.css';
import { TankWarsApp } from './ui/app';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app root element');
}

new TankWarsApp(root);
