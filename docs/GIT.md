# Перенос истории разработки

Отдельный файл DungeonDesk-0.5.0.bundle содержит историю Git, без node_modules, пользовательских данных, собранного EXE и dist. Для получения рабочей копии выполните в папке с бандлом

    git clone DungeonDesk-0.5.0.bundle DungeonDesk-source
    cd DungeonDesk-source
    git log --oneline -5

Для создания нового приватного репозитория в личном аккаунте через установленный GitHub CLI сначала проверьте учётную запись. Если вход ещё не выполнен, используйте gh auth login. Не публикуйте токены в чате или файлах проекта.

    gh auth status
    gh repo create DungeonDesk --private --source=. --remote=origin --push
    gh repo view --json url,visibility

Если имя уже занято, остановитесь и проверьте владельца и приватность существующего репозитория. Не используйте принудительную отправку. Для сборки клона выполните npm ci и npm run build.
