// @ts-check

import starlight from '@astrojs/starlight';
import { defineConfig, passthroughImageService } from 'astro/config';

export default defineConfig({
	site: 'https://docs.applonelabs.com',
	devToolbar: { enabled: false },
	image: { service: passthroughImageService() },
	integrations: [
		starlight({
			title: 'Gowave',
			logo: {
				light: './src/assets/icon-light.svg',
				dark: './src/assets/icon-dark.svg',
				alt: '',
			},
			defaultLocale: 'root',
			locales: {
				root: { label: 'Русский', lang: 'ru' },
				en: { label: 'English', lang: 'en' },
			},
			social: [
				{ icon: 'github', label: 'GitHub', href: 'https://github.com/aaaSaZaN/gowave' },
				{ icon: 'telegram', label: 'Telegram', href: 'https://t.me/+XDyuXROASUg5MTAy' },
			],
			editLink: { baseUrl: 'https://github.com/aaaSaZaN/gowave-docs/edit/main/' },
			customCss: ['./src/styles/custom.css'],
			expressiveCode: {
				// ClientRouter preloads head styles only. A late stylesheet inside the first
				// code block would reflow the new article after the swap.
				emitExternalStylesheet: false,
				defaultProps: { wrap: true },
				styleOverrides: {
					borderRadius: 'var(--gowave-radius)',
					borderColor: 'var(--gw-border)',
					codePaddingBlock: '1rem',
				},
				plugins: [
					{
						name: 'Gowave code labels',
						hooks: {
							preprocessCode({ codeBlock }) {
								codeBlock.props.title ??= codeBlock.language;
							},
						},
					},
				],
			},
			components: {
				Head: './src/components/DocsHead.astro',
				PageFrame: './src/components/DocsFrame.astro',
				Header: './src/components/SiteHeader.astro',
				Hero: './src/components/HomeHero.astro',
				Sidebar: './src/components/DocsSidebar.astro',
				PageTitle: './src/components/DocsPageTitle.astro',
				PageSidebar: './src/components/DocsTableOfContents.astro',
			},
			sidebar: [
				{
					label: 'Обзор',
					translations: { en: 'Overview' },
					items: ['overview/quick-start', 'overview/comparison'],
				},
				{
					label: 'Установка',
					translations: { en: 'Install' },
					items: [
						'install/requirements',
						'install/installer',
						'install/docker',
						'install/systemd',
						{
							label: 'Reverse proxy',
							items: [
								'install/reverse-proxy/overview',
								'install/reverse-proxy/caddy',
								'install/reverse-proxy/nginx',
								'install/reverse-proxy/ssl-preread',
							],
						},
						{
							label: 'Go-нода',
							translations: { en: 'Go node' },
							items: ['install/node/install', 'install/node/configuration', 'install/node/cli'],
						},
						{
							label: 'Страница подписки',
							translations: { en: 'Subscription page' },
							items: [
								'install/subscription-page/same-server',
								'install/subscription-page/separate-server',
							],
						},
						'install/updating',
					],
				},
				{
					label: 'Возможности',
					translations: { en: 'Features' },
					items: [
						'features/subscription-rules',
						'features/templates',
						'features/template-variables',
						'features/notifications',
					],
				},
				{
					label: 'Миграция',
					translations: { en: 'Migration' },
					items: [
						'migration/remnawave',
						'migration/pasarguard',
						'migration/3x-ui',
						'migration/sqlite-to-docker',
						'migration/postgres-18',
						'migration/docker-node',
					],
				},
				{
					label: 'Справочник',
					translations: { en: 'Reference' },
					items: ['reference/cli', 'reference/environment', 'reference/logs'],
				},
				{
					label: 'Ещё',
					translations: { en: 'More' },
					items: ['benchmarks', 'development'],
				},
			],
		}),
	],
});
