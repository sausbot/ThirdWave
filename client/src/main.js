import './styles.css';
import { makeDraggable } from './badges.js';
import { setupSearch } from './search.js';

document.querySelectorAll('.svg-badge').forEach(makeDraggable);

setupSearch({
  form: document.getElementById('search-form'),
  input: document.getElementById('city_name'),
  loading: document.getElementById('loading'),
  result: document.getElementById('result'),
});
