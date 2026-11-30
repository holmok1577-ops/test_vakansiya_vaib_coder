# CRM + 1C client merge

Публичный JSON: <https://holmok1577-ops.github.io/test_vakansiya_vaib_coder/result.json>

Решение забирает все страницы обоих API, нормализует контакты, исключает spam и записи без валидных контактов, удаляет служебные контакты и транзитивно объединяет клиентов через Union-Find. После объединения из `clients[]` исключаются клиенты с итоговой суммой меньше 200; `duplicates_merged` считается до этого фильтра, `unique_clients` — после.

```bash
npm test
npm run build
```

Повторный запуск детерминированно пересобирает один `result.json` и не накапливает состояние.
