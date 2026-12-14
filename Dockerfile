# NX Solutions — static site served by nginx
FROM nginx:1.27-alpine

# Remove the default nginx config and add ours
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/nx.conf

# Hub proxy secret: the image's entrypoint renders templates with envsubst at
# start. The default keeps nginx valid when the variable is not set (the Hub
# then simply ignores the header).
# R2_PUBLIC_ORIGIN is the public r2.dev host of the media bucket (nx-media)
# that media.nx.sa is served from (deploy/nginx/media.conf.template).
ENV NGINX_ENVSUBST_OUTPUT_DIR=/etc/nginx/snippets \
    HUB_PROXY_SECRET=not-set \
    R2_PUBLIC_ORIGIN=pub-c9deab024d154a8e802f9651f954ec00.r2.dev
RUN mkdir -p /etc/nginx/snippets
COPY deploy/nginx/hub-proxy.conf.template /etc/nginx/templates/hub-proxy.conf.template
COPY deploy/nginx/media.conf.template /etc/nginx/templates/media.conf.template

# Copy the static site into nginx's web root
COPY . /usr/share/nginx/html

# Drop files that should never be served
RUN rm -rf /usr/share/nginx/html/.git \
           /usr/share/nginx/html/.claude \
           /usr/share/nginx/html/Dockerfile \
           /usr/share/nginx/html/nginx.conf \
           /usr/share/nginx/html/.dockerignore \
           /usr/share/nginx/html/HANDOFF_README.md \
           /usr/share/nginx/html/diag-zoho.html \
           /usr/share/nginx/html/docs \
           /usr/share/nginx/html/deploy \
           /usr/share/nginx/html/README.md \
           /usr/share/nginx/html/CLAUDE.md \
           /usr/share/nginx/html/CHANGELOG.md \
           /usr/share/nginx/html/CONTRIBUTING.md \
           /usr/share/nginx/html/SECURITY.md \
           /usr/share/nginx/html/.github \
           /usr/share/nginx/html/.DS_Store

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -q --spider http://localhost/en/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
