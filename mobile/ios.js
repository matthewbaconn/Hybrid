import { LocalNotifications } from '@capacitor/local-notifications';
import { reminderManager } from './reminders.mjs';
import { healthMarks } from './health.mjs';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Camera, CameraSource, CameraResultType } from '@capacitor/camera';

async function openProvider(url) {
  if (new URL(url).protocol !== 'https:') throw new Error('Invalid provider address.');
  await Browser.open({ url });
}

async function receive(url, cold) {
  const link = new URL(url);
  if (link.protocol !== 'mileset:' || link.host !== 'oauth' || link.pathname !== '/') return;
  const query = new URLSearchParams();
  for (const key of ['garmin', 'strava', 'device', 'r']) {
    const value = link.searchParams.get(key);
    if (value && /^[a-z]{1,24}$/.test(value)) query.set(key, value);
  }
  if (!['garmin', 'strava', 'device'].some(key => query.has(key))) return;
  if (cold && sessionStorage.getItem('ios-return') === url) return;
  sessionStorage.setItem('ios-return', url);
  await Browser.close().catch(() => {});
  location.replace('/index.html?' + query.toString() + '#today');
}

async function mealPhoto({ analyze, save, manual }) {
  if (document.querySelector('.meal-review')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'meal-review';
  dialog.setAttribute('aria-label', 'Meal photo');
  dialog.innerHTML = '<form><h2>Meal photo</h2><div class="meal-step"></div><p role="alert" hidden></p><button class="btn primary" type="submit" hidden></button><button class="btn" type="button" data-manual>Enter manually</button><button class="linkbtn" type="button" data-close>Cancel</button></form>';
  const form = dialog.querySelector('form'), step = form.querySelector('.meal-step');
  const submit = form.querySelector('[type=submit]'), error = form.querySelector('[role=alert]');
  const close = () => { dialog.close(); dialog.remove(); };
  form.querySelector('[data-close]').onclick = close;
  form.querySelector('[data-manual]').onclick = () => { close(); manual(); };
  dialog.oncancel = event => { event.preventDefault(); if (!saving) close(); };
  let saving = false, photo, items;
  document.body.append(dialog);
  dialog.showModal();
  function failed(message) { error.hidden = false; error.textContent = message; }
  step.innerHTML = '<p>Take a photo of your meal or choose one from Photos.</p>';
  for (const [label, source] of [['Take photo', CameraSource.Camera], ['Choose from Photos', CameraSource.Photos]]) {
    const button = document.createElement('button');
    button.className = 'btn'; button.type = 'button'; button.textContent = label; step.append(button);
    button.onclick = async () => {
      error.hidden = true;
      try {
        const image = await Camera.getPhoto({ source, resultType: CameraResultType.DataUrl, quality: 75, width: 1024, height: 1024, saveToGallery: false });
        if (!dialog.isConnected) return;
        if (!image.dataUrl?.startsWith('data:image/jpeg;base64,')) throw new Error('Unreadable image');
        photo = image.dataUrl;
        step.innerHTML = '<p>Send this photo to Mileset’s AI provider to estimate the foods, calories and macros?</p>';
        const preview = document.createElement('img'); preview.alt = 'Selected meal'; preview.src = photo; step.prepend(preview);
        submit.textContent = 'Send photo for estimate'; submit.hidden = false;
      } catch (err) {
        if (!/cancel/i.test(err.message)) failed('Couldn’t open that photo. For the camera, allow Mileset camera access in Settings. You can also choose a photo or enter the meal manually.');
      }
    };
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled || !photo && !items) return;
    error.hidden = true; submit.disabled = true;
    try {
      if (!items) {
        submit.textContent = 'Reading meal…';
        const result = await analyze(photo);
        if (!dialog.isConnected) return;
        items = result.items; photo = null;
        step.innerHTML = '<p>Review each estimate before saving it to your diary.</p>';
        for (const [i, item] of items.entries()) {
          const group = document.createElement('fieldset'), legend = document.createElement('legend');
          legend.textContent = 'Food ' + (i + 1); group.append(legend);
          for (const [key, title] of Object.entries({name:'Food name', cal:'Calories (kcal)', protein:'Protein (g)', carbs:'Carbs (g)', fat:'Fat (g)'})) {
            const label = document.createElement('label'), input = document.createElement('input');
            label.textContent = title; input.required = true; input.name = key;
            if (key === 'name') { input.maxLength = 80; input.value = item.name; }
            else { input.type = 'number'; input.min = '0'; input.step = '1'; input.value = Math.max(0, Math.round(Number(item[key]) || 0)); }
            label.append(input); group.append(label);
          }
          step.append(group);
        }
      } else {
        const edited = [...form.querySelectorAll('fieldset')].map(group => Object.fromEntries([...group.querySelectorAll('input')].map(input => [input.name, input.type === 'number' ? input.valueAsNumber : input.value.trim()])));
        if (edited.some(item => !item.name)) throw new Error('Give each food a name before saving.');
        saving = true; form.querySelectorAll('button').forEach(button => button.disabled = true);
        submit.textContent = 'Saving…'; await save(edited); close();
      }
    } catch (err) { failed(err.message || 'Couldn’t finish. Try again or enter the meal manually.'); }
    finally {
      saving = false; form.querySelectorAll('button').forEach(button => button.disabled = false);
      submit.textContent = items ? 'Save to diary' : 'Send photo for estimate';
    }
  };
}

if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios') {
  const health = registerPlugin('WorkoutHealth');
  window.MilesetIOS = { reminders: reminderManager(LocalNotifications), mealPhoto, openProvider, healthMarks, readWorkouts: () => health.readWorkouts() };
  Browser.addListener('browserFinished', () => window.dispatchEvent(new Event('ios-provider-dismissed')));
  App.addListener('appUrlOpen', ({ url }) => receive(url, false));
  App.getLaunchUrl().then(result => result?.url && receive(result.url, true));
}

