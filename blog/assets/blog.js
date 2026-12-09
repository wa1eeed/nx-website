// NX Blog: copy-link button and table-of-contents highlight.
(function () {
  var copy = document.querySelector('.bx-copy');
  if (copy) {
    copy.addEventListener('click', function () {
      var done = function () {
        copy.classList.add('ok');
        copy.setAttribute('title', copy.getAttribute('data-copied'));
        setTimeout(function () { copy.classList.remove('ok'); }, 1800);
      };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done, function () {});
    });
  }

  var links = document.querySelectorAll('.bx-toc a');
  if (!links.length || !('IntersectionObserver' in window)) return;
  var map = {};
  links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      links.forEach(function (a) { a.classList.remove('on'); });
      var a = map[e.target.id];
      if (a) a.classList.add('on');
    });
  }, { rootMargin: '-90px 0px -70% 0px' });
  Object.keys(map).forEach(function (id) {
    var h = document.getElementById(id);
    if (h) io.observe(h);
  });
})();
