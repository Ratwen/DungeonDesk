# GitHub и локальная история

Рабочий репозиторий [Ratwen/DungeonDesk](https://github.com/Ratwen/DungeonDesk) приватный. Основная ветка на GitHub — main. Оставьте доступ подключённого приложения GitHub к этому репозиторию с правом записи. Токены и пароли в чат отправлять не нужно.

GitHub начинается с переноса дерева версии 0.5.0. Изменения 0.6.0 опубликованы отдельными коммитами через коннектор. Хеши коммитов отличаются от локальных, для сверки содержимого сравниваются хеши деревьев. Локальная master содержит исходную историю. Не отправляйте её принудительно поверх main.

Для разработки с GitHub на другой машине используйте авторизованный Git.

    git clone https://github.com/Ratwen/DungeonDesk.git
    cd DungeonDesk
    npm ci
    npm run build

## Локальная история

Отдельный файл DungeonDesk-0.6.0.bundle содержит полную локальную историю без пользовательских данных, собранного EXE и dist.

    git clone DungeonDesk-0.6.0.bundle DungeonDesk-source
    cd DungeonDesk-source
    git log --oneline -5
