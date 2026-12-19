/* NX Solutions — analytics integrations (MANAGED)
   Loaded via `defer` on every page as:
     <script src="/assets/js/nx-analytics.js?v=120" defer></script>
   Google Analytics 4 (gtag.js), property G-PH5BPW7MM2. Google Tag Manager
   is added separately in each page's <head>. The external script is injected
   async so it never blocks first paint. */
(function () {
  'use strict';
  var GA4_ID = 'G-PH5BPW7MM2';
  function inject() {
    var head = document.head || document.getElementsByTagName('head')[0];
    if (!head || document.getElementById('ga4script')) return;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', GA4_ID);
    var ga = document.createElement('script');
    ga.id = 'ga4script';
    ga.async = true;
    ga.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA4_ID;
    head.appendChild(ga);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject);
  else inject();
})();
