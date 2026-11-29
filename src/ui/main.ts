import { mount } from 'svelte';
import App from './App.svelte';

const target = document.getElementById('app');
if (!target) {
  throw new Error('Falta el elemento #app en index.html');
}

mount(App, { target });
