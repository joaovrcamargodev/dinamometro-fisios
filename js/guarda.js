// Não abre dentro de iframe de outro site (o GitHub Pages não deixa mandar o cabeçalho X-Frame-Options)
if (window.top !== window.self) { document.documentElement.style.display = 'none'; try { window.top.location = window.self.location.href; } catch (e) { } }
