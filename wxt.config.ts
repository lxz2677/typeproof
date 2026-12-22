import { defineConfig } from 'wxt';

const EXTENSION_ICONS = {
  16: 'icon/16.png',
  32: 'icon/32.png',
  48: 'icon/48.png',
  96: 'icon/96.png',
  128: 'icon/128.png',
};

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Typeproof',
    description: '本地记录打字节奏，一键生成极简「手搓创作」静态证明卡',
    icons: EXTENSION_ICONS,
    action: {
      default_title: 'Typeproof',
      default_icon: EXTENSION_ICONS,
    },
    permissions: ['storage'],
  },
});
