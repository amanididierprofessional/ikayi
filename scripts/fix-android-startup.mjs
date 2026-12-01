import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Keep the Android launch theme and system bars aligned with the device appearance.
export function fixAndroidStartup(root = process.cwd()) {
  const main = path.join(root, 'android/app/src/main');
  const manifestPath = path.join(main, 'AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) throw new Error('Android project missing. Run npx cap add android first.');
  const manifest = fs.readFileSync(manifestPath, 'utf8');
  const activity = [...manifest.matchAll(/<activity\b[\s\S]*?<\/activity>/g)]
    .find(([xml]) => xml.includes('android.intent.action.MAIN') && xml.includes('android.intent.category.LAUNCHER'))?.[0];
  const theme = activity?.match(/android:theme="@style\/([^"\s]+)"/)?.[1];
  if (!theme || !/^[\w.]+$/.test(theme)) throw new Error('Cannot identify a unique launcher activity theme; no resources changed.');
  const res = path.join(main, 'res');
  const basePath = path.join(res, 'values/styles.xml');
  const base = fs.readFileSync(basePath, 'utf8');
  const escaped = theme.replaceAll('.', '\\.');
  const stylePattern = new RegExp(`<style\\b(?=[^>]*\\bname="${escaped}")[^>]*>[\\s\\S]*?<\\/style>`);
  const original = base.match(stylePattern)?.[0];
  if (!original) throw new Error(`Launch theme ${theme} not found in values/styles.xml; no resources changed.`);
  const icon = '@drawable/ikayi_startup_icon';
  const background = '@color/ikayi_startup_background';
  function patchStyle(style, platform = false, dark = false) {
    const items = {
      'android:windowBackground': background,
      'android:windowIsTranslucent': 'false',
      'android:statusBarColor': '@color/ikayi_system_background',
      'android:navigationBarColor': '@color/ikayi_system_background',
      'android:windowLightStatusBar': dark ? 'false' : 'true',
      'android:windowLightNavigationBar': dark ? 'false' : 'true',
    };
    if (/Theme\.SplashScreen/.test(style) || /name="windowSplashScreen/.test(style)) {
      items.windowSplashScreenBackground = background;
      items.windowSplashScreenAnimatedIcon = icon;
      items.windowSplashScreenAnimationDuration = '0';
    }
    if (platform) {
      items['android:windowSplashScreenBackground'] = background;
      items['android:windowSplashScreenAnimatedIcon'] = icon;
      items['android:windowSplashScreenAnimationDuration'] = '0';
      items['android:windowSplashScreenIconBackgroundColor'] = background;
    }
    return setStyleItems(style, items);
  }
  function setStyleItems(style, items) {
    for (const [name, value] of Object.entries(items)) {
      const pattern = new RegExp(`<item\\s+name="${name}"[^>]*>[\\s\\S]*?<\\/item>`);
      const item = `<item name="${name}">${value}</item>`;
      style = pattern.test(style) ? style.replace(pattern, item) : style.replace('</style>', `    ${item}\n    </style>`);
    }
    return style;
  }
  const changes = [];
  for (const folder of fs.readdirSync(res).filter((name) => /^values(?:-|$)/.test(name))) {
    const dark = folder.includes('night');
    for (const file of fs.readdirSync(path.join(res, folder)).filter((name) => name.endsWith('.xml'))) {
      const target = path.join(res, folder, file);
      const source = fs.readFileSync(target, 'utf8');
      // Capacitor switches to AppTheme.NoActionBar before it creates the WebView.
      const activityPattern = /<style\b(?=[^>]*\bname="AppTheme\.NoActionBar")[^>]*>[\s\S]*?<\/style>/;
      const patched = source
        .replace(stylePattern, (style) => patchStyle(style, /-v(?:3[1-9]|[4-9]\d)/.test(folder), dark))
        .replace(activityPattern, (style) => setStyleItems(style, { 'android:windowBackground': background }));
      if (patched !== source) changes.push([target, patched]);
    }
  }
  for (const [folder, color] of [['values', '#FAF8F5'], ['values-night', '#2B241F']]) {
    const target = path.join(res, folder, 'ikayi_startup.xml');
    const xml = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="ikayi_startup_background">#D75A1B</color>\n  <color name="ikayi_system_background">${color}</color>\n</resources>\n`;
    changes.push([target, xml]);
  }
  const v31Path = path.join(res, 'values-v31/styles.xml');
  const v31 = fs.existsSync(v31Path) ? fs.readFileSync(v31Path, 'utf8') : '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n';
  if (!stylePattern.test(v31)) changes.push([v31Path, v31.replace('</resources>', `${patchStyle(original, true, false)}\n</resources>`)]);
  const v31NightPath = path.join(res, 'values-night-v31/styles.xml');
  const v31Night = fs.existsSync(v31NightPath) ? fs.readFileSync(v31NightPath, 'utf8') : '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n';
  if (!stylePattern.test(v31Night)) changes.push([v31NightPath, v31Night.replace('</resources>', `${patchStyle(original, true, true)}\n</resources>`)]);
  const iconSource = path.join(root, 'assets/android-splash-icon.png');
  const iconTarget = path.join(res, 'drawable-nodpi/ikayi_startup_icon.png');
  if (!fs.existsSync(iconSource)) throw new Error('Missing branded Android splash icon: assets/android-splash-icon.png');
  fs.mkdirSync(path.dirname(iconTarget), { recursive: true });
  fs.copyFileSync(iconSource, iconTarget);
  for (const [target, content] of changes) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  return { theme, files: changes.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.includes('--if-present') && !fs.existsSync('android/app/src/main/AndroidManifest.xml')) {
      console.log('No native Android project here; startup patch skipped.');
    } else {
      const result = fixAndroidStartup();
      console.log(`Ikayi startup theme patched (${result.theme}); system bars follow day/night mode; launcher logo unchanged.`);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Startup patch failed');
    process.exitCode = 1;
  }
}
