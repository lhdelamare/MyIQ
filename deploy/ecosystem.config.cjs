module.exports = {
  apps: [
    {
      name: 'cogniva',
      cwd: './backend',
      script: 'dist/index.js',
      instances: 1, // SQLite local exige processo único de escrita
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
      },
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      time: true,
    },
  ],
};
