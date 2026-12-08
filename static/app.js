'use strict';

const icons = {
  brand: '<path d="M3 12h4l2-5 4 10 2-5h6"/><path d="M4 9V5h16v4M4 15v4h16v-4"/>',
  activity: '<path d="M3 12h4l2-5 4 10 2-5h6"/>',
  stethoscope: '<path d="M6 3H4v6a5 5 0 0 0 10 0V3h-2m-3 11v2a4 4 0 0 0 8 0v-2"/><circle cx="17" cy="11" r="3"/>',
  trend: '<path d="M3 19h18M4 15l5-5 4 3 6-7m-5 0h5v5"/>',
  message: '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.3-3a7.5 7.5 0 1 1 13.7-4.5Z"/><path d="M9 11h7m-7 3h4"/>',
  history: '<path d="M4.3 8.7A8.5 8.5 0 1 1 4 15M4 4v5h5m3-2v5l3 2"/>',
  layers: '<path d="M12 3 3 8l9 5 9-5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  chevron: '<path d="m10 6 6 6-6 6"/>',
  code: '<path d="m8 7-5 5 5 5m8-10 5 5-5 5m-3-13-2 16"/>',
  audio: '<path d="M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4"/>',
  fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M5 11h8m1 2h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6l-3-3m-1 2 2 2h2"/>',
  gauge: '<path d="M4 18a9 9 0 1 1 16 0H4Zm8-3 4-5M6 12h1m5-5v1m5 4h1"/><circle cx="12" cy="15" r="1"/>',
  car: '<path d="m5 11 2-5h10l2 5M6 17v2m12-2v2M4 17h16v-4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v4Zm3-3h2m6 0h2"/>',
  spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm6 13 1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z"/>',
  scan: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4M4 12h16"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  upload: '<path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4"/>',
  download: '<path d="M12 4v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  report: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  light: '<path d="M12 4 21 19H3L12 4Z"/><path d="M12 10v4m0 3h.01"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19a2.1 2.1 0 0 1-3-3l7.5-7.5a4 4 0 0 1-2-2Z"/><path d="M14.5 6.5 17 4"/>',
  printer: '<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
  arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4V8Z"/><circle cx="12" cy="13" r="3.5"/>',
  vin: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10v4m3-4v4m3-4v4m4-4v4"/>'
};

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function setIcon(node, name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '24');
  svg.setAttribute('height', '24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = icons[name];
  node.append(svg);
}

function icon(name, className) {
  const node = element('span', className);
  node.dataset.icon = name;
  setIcon(node, name);
  return node;
}

document.querySelectorAll('[data-icon]').forEach(node => setIcon(node, node.dataset.icon));

const text = {
  pageDiagnosis: ['Диагностика', 'Диагностика'],
  pagePrediction: ['Прогноз', 'Болжам'],
  pageAssistant: ['AI-ассистент', 'AI көмекшісі'],
  pageHistory: ['История', 'Тарих'],
  pageGarage: ['Гараж', 'Гараж'],
  pageModel: ['О модели', 'Модель туралы'],
  kindDiagnosis: ['Диагностика по симптомам', 'Белгілер бойынша диагностика'],
  kindDtc: ['Код OBD-II', 'OBD-II коды'],
  kindAudio: ['Анализ звука', 'Дыбысты талдау'],
  kindFuel: ['Расход топлива', 'Отын шығыны'],
  kindTelemetry: ['Телеметрия', 'Телеметрия'],
  kindAssistant: ['Справочник', 'Анықтамалық'],
  modeSymptoms: ['Опишите симптомы и нажмите «Начать диагностику».', 'Белгілерді сипаттап, «Диагностиканы бастау» түймесін басыңыз.'],
  modeDtc: ['Введите код, чтобы получить его описание.', 'Сипаттамасын көру үшін кодты енгізіңіз.'],
  modeAudio: ['Загрузите WAV-файл, чтобы увидеть параметры сигнала.', 'Сигнал параметрлерін көру үшін WAV файлын жүктеңіз.'],
  modeFuel: ['Введите расход, чтобы сравнить показания.', 'Көрсеткіштерді салыстыру үшін отын шығынын енгізіңіз.'],
  modeTelemetry: ['Загрузите CSV, чтобы увидеть параметры поездки.', 'Сапар параметрлерін көру үшін CSV файлын жүктеңіз.'],
  modeLights: ['Загрузите фото индикатора или выберите значок.', 'Индикатор фотосын жүктеңіз немесе белгішені таңдаңыз.'],
  whyModel: ['Почему модель так решила', 'Модель неге осылай шешті'],
  whyModelHint: ['Слова, которые сильнее всего повлияли на выбор категории (веса логистической регрессии).', 'Санатты таңдауға ең көп әсер еткен сөздер (логистикалық регрессия салмақтары).'],
  confidence: ['Уверенность модели: {0}', 'Модель сенімділігі: {0}'],
  confidenceHigh: ['высокая', 'жоғары'],
  confidenceMedium: ['средняя', 'орташа'],
  confidenceLow: ['низкая — уточните симптомы', 'төмен — белгілерді нақтылаңыз'],
  repairHeading: ['Ориентировочная стоимость ремонта', 'Жөндеудің шамамен құны'],
  repairCost: ['Стоимость', 'Құны'],
  repairDays: ['Время в сервисе', 'Сервистегі уақыт'],
  repairDrive: ['Можно ехать?', 'Жүруге бола ма?'],
  driveNo: ['Нет, вызовите эвакуатор', 'Жоқ, эвакуатор шақырыңыз'],
  driveShort: ['Недалеко, до сервиса', 'Сервиске дейін ғана'],
  driveOk: ['Да, но запланируйте проверку', 'Иә, бірақ тексеруді жоспарлаңыз'],
  daysUnit: [' дн.', ' күн'],
  repairNote: ['Цены для Алматы и Астаны, запчасти и работа. Точная сумма зависит от модели и сервиса.', 'Алматы мен Астанадағы бағалар, бөлшектер мен жұмыс. Нақты сома модель мен сервиске байланысты.'],
  repairPremium: ['Для премиальной марки цена увеличена.', 'Премиум марка үшін баға жоғарылатылды.'],
  anomaliesFound: ['Isolation Forest нашёл необычные замеры: {0}', 'Isolation Forest әдеттен тыс өлшемдерді тапты: {0}'],
  anomaliesNone: ['Isolation Forest не нашёл необычных замеров.', 'Isolation Forest әдеттен тыс өлшемдерді таппады.'],
  anomaliesFew: ['Для поиска аномалий нужно не меньше 8 замеров.', 'Аномалияларды іздеу үшін кемінде 8 өлшем қажет.'],
  anomalyRow: ['№{0}', '№{0}'],
  modelCompare: ['Сравнение моделей (macro-F1 на валидации)', 'Модельдерді салыстыру (валидациядағы macro-F1)'],
  modelPerClass: ['Качество по категориям (F1 на тесте)', 'Санаттар бойынша сапа (тесттегі F1)'],
  modelConfusion: ['Матрица ошибок на тесте', 'Тесттегі қателер матрицасы'],
  modelConfusionHint: ['Строки — правильная категория, столбцы — ответ модели. Тёмнее значит больше обращений.', 'Жолдар — дұрыс санат, бағандар — модель жауабы. Қою түс көп шағымды білдіреді.'],
  modelTop3: ['Top-3 accuracy', 'Top-3 accuracy'],
  modelBaseline: ['Базовая точность (самый частый класс)', 'Базалық дәлдік (ең жиі класс)'],
  modelData: ['Данные', 'Деректер'],
  modelDataText: ['{0} обращений владельцев в NHTSA за {1}. Выборки разделены по марке и модели, чтобы модель не запоминала конкретные машины.', 'NHTSA-ға {1} жылдары түскен иелердің {0} шағымы. Модель нақты көліктерді жаттап алмауы үшін жинақтар марка мен модель бойынша бөлінген.'],
  modelLogReg: ['Logistic Regression', 'Logistic Regression'],
  modelForest: ['Random Forest', 'Random Forest'],
  modelRuKk: ['Проверка на русских и казахских фразах (top-1)', 'Орысша және қазақша тіркестердегі тексеру (top-1)'],
  modelRuKkRu: ['Русский', 'Орысша'],
  modelRuKkKk: ['Казахский', 'Қазақша'],
  modelRuKkText: ['{0} фраз размечены вручную и не участвовали в обучении. Модель ответила на {1}, из них верно {2}. На остальные фразы не хватило слов в словаре перевода: это главный аргумент за мультиязычные эмбеддинги.', 'Қолмен белгіленген {0} тіркес оқытуға қатыспаған. Модель {1} тіркеске жауап берді, оның {2} дұрыс. Қалғандарына аударма сөздігіндегі сөздер жетпеді: бұл көптілді эмбеддингтерге басты дәлел.'],
  modelPipeline: ['Как получается ответ', 'Жауап қалай шығады'],
  modelStep1: ['Текст на русском или казахском переводится в английские признаки по словарю фраз.', 'Орысша немесе қазақша мәтін тіркестер сөздігі арқылы ағылшын белгілеріне аударылады.'],
  modelStep2: ['TF-IDF превращает слова и пары слов в числа.', 'TF-IDF сөздер мен сөз жұптарын сандарға айналдырады.'],
  modelStep3: ['Логистическая регрессия выдаёт вероятность для каждой из 7 категорий.', 'Логистикалық регрессия 7 санаттың әрқайсысына ықтималдық береді.'],
  modelStep4: ['Локальная база симптомов уточняет причину, а 3D-модель подсвечивает зону.', 'Белгілердің жергілікті базасы себепті нақтылайды, ал 3D-модель аймақты белгілейді.'],
  modelLimits: ['Ограничения', 'Шектеулер'],
  modelLimitsText: ['Модель обучена на англоязычных жалобах из США. Сравнение с мультиязычными эмбеддингами (multilingual-e5, LaBSE) подготовлено в experiments/compare_embeddings.py, но не запускалось: нужен доступ к Hugging Face и исходным данным NHTSA.', 'Модель АҚШ-тағы ағылшын тіліндегі шағымдарға үйретілген. Көптілді эмбеддингтермен (multilingual-e5, LaBSE) салыстыру experiments/compare_embeddings.py ішінде дайындалған, бірақ іске қосылмаған: Hugging Face пен NHTSA бастапқы деректеріне қолжетімділік керек.'],
  check: ['Проверка', 'Тексеру'],
  checkpoints: ['Что проверить', 'Нені тексеру керек'],
  possibleCauses: ['Возможные причины', 'Ықтимал себептер'],
  knowledgeHeading: ['Совпадения в базе симптомов', 'Белгілер базасындағы сәйкестіктер'],
  urgency: ['Срочность · {0}', 'Жеделдігі · {0}'],
  candidateHeading: ['Категории по описанию симптомов', 'Белгілердің сипаттамасына сай санаттар'],
  candidateScore: ['Балл модели для категории жалобы', 'Шағым санатына берілген модель бағасы'],
  diagnosisUnavailable: ['Модель недоступна', 'Модель қолжетімсіз'],
  diagnosisDetails: ['Нужно больше подробностей', 'Толығырақ сипаттаңыз'],
  clarificationHeading: ['Уточните симптомы', 'Белгілерді нақтылаңыз'],
  clarificationHint: ['Ответьте на те вопросы, на которые знаете ответ.', 'Жауабын білетін сұрақтарды таңдаңыз.'],
  clarificationOption: ['Выберите ответ', 'Жауапты таңдаңыз'],
  clarificationApply: ['Уточнить результат', 'Нәтижені нақтылау'],
  clarificationSaved: ['Учтённые уточнения', 'Ескерілген нақтылаулар'],
  discussResult: ['Обсудить результат', 'Нәтижені талқылау'],
  discussQuestion: ['Что проверить первым по этому результату?', 'Осы нәтиже бойынша алдымен нені тексеру керек?'],
  assistantContext: ['К вопросу прикреплён результат диагностики', 'Сұраққа диагностика нәтижесі тіркелді'],
  assistantContextRemove: ['Убрать результат', 'Нәтижені алып тастау'],
  assistantContextDetails: ['Данные проверки', 'Тексеру деректері'],
  assistantContextSymptoms: ['Симптомы', 'Белгілер'],
  assistantContextAdditional: ['Дополнительные симптомы', 'Қосымша белгілер'],
  assistantContextFindings: ['Результаты проверки', 'Тексеру нәтижелері'],
  assistantReading: ['Разбираем результат', 'Нәтиже талдануда'],
  assistantReadingHint: ['Подбираем первые шаги проверки.', 'Тексерудің алғашқы қадамдарын анықтап жатырмыз.'],
  needMeasurements: ['Для графика нужны два измерения.', 'Графикке кемінде екі өлшем қажет.'],
  sourceLink: ['Открыть источник', 'Дереккөзді ашу'],
  yearSuffix: [' г.', ' ж.'],
  duration: ['Длительность', 'Ұзақтығы'],
  sampleRate: ['Частота выборки', 'Дискреттеу жиілігі'],
  channels: ['Каналы', 'Арналар'],
  dominantFrequency: ['Пик спектра', 'Спектр шыңы'],
  rmsLevel: ['Среднекв. уровень', 'Орташа квадраттық деңгей'],
  peakLevel: ['Пиковый уровень', 'Шыңдық деңгей'],
  waveformLabel: ['Пиковая амплитуда сигнала по времени', 'Сигналдың уақыт бойынша шыңдық амплитудасы'],
  currentFuel: ['Текущий', 'Ағымдағы'],
  historicalFuel: ['Из истории', 'Тарихтан'],
  normalFuel: ['Обычный', 'Әдеттегі'],
  change: ['Изменение', 'Өзгеріс'],
  fuelPlot: ['Расход по сохранённым замерам, л/100 км', 'Сақталған өлшемдердегі шығын, л/100 км'],
  measurements: ['Замеры', 'Өлшемдер'],
  temperature: ['Температура', 'Температура'],
  revolutions: ['Обороты', 'Айналым'],
  rpm: [' об/мин', ' айн/мин'],
  speed: ['Скорость', 'Жылдамдық'],
  speedUnit: [' км/ч', ' км/сағ'],
  temperaturePlot: ['Температура охлаждающей жидкости за поездку, °C', 'Сапар кезіндегі салқындатқыш сұйықтық температурасы, °C'],
  temperatureTrend: ['Тренд температуры', 'Температура үрдісі'],
  trendMethod: ['Как рассчитано', 'Есептеу тәсілі'],
  trendScope: ['Оценка по последним замерам этой поездки при сохранении текущего тренда.', 'Осы сапардың соңғы өлшемдері бойынша қазіргі үрдіс сақталғанда берілетін баға.'],
  tripLoading: ['Загружаем график поездки…', 'Сапар графигі жүктеліп жатыр…'],
  tripSamplesUnavailable: ['График этой поездки недоступен.', 'Бұл сапардың графигі қолжетімсіз.'],
  tripUnusualReadings: ['Необычные замеры ({0})', 'Ерекше өлшемдер ({0})'],
  latestMeasurement: ['Последний замер', 'Соңғы өлшем'],
  horizon: ['Через {0}', '{0} кейін'],
  trend: ['Тренд', 'Үрдіс'],
  emptyDiagnosis: ['Здесь появится результат', 'Нәтиже осы жерде көрсетіледі'],
  emptyAssistant: ['Здесь появится ответ', 'Жауап осы жерде көрсетіледі'],
  emptyAssistantHint: ['Введите код или автомобильный термин.', 'Кодты немесе автокөлік терминін енгізіңіз.'],
  serverError: ['Сервер не смог обработать запрос. Попробуйте ещё раз.', 'Сервер сұрауды өңдей алмады. Қайта көріңіз.'],
  connectionError: ['Не удалось подключиться к локальному серверу.', 'Жергілікті серверге қосылу мүмкін болмады.'],
  processing: ['Обрабатываем…', 'Өңделуде…'],
  historyLoading: ['Загрузка истории…', 'Тарих жүктелуде…'],
  historyLoadingHint: ['Читаем сохранённые проверки.', 'Сақталған тексерулер оқылуда.'],
  historySelect: ['Проверка не выбрана', 'Тексеру таңдалмаған'],
  historySelectHint: ['Выберите запись в списке.', 'Тізімнен жазбаны таңдаңыз.'],
  historyEmpty: ['История пуста', 'Тарих бос'],
  historyEmptyHint: ['После первой проверки результат появится здесь.', 'Алғашқы тексеруден кейін нәтиже осы жерде көрсетіледі.'],
  garageHistoryEmptyHint: ['Для выбранного автомобиля пока нет проверок.', 'Таңдалған көлік бойынша әзірге тексеру жоқ.'],
  historyUnavailable: ['История недоступна', 'Тарих қолжетімсіз'],
  garageLoading: ['Загрузка гаража…', 'Гараж жүктелуде…'],
  garageLoadingHint: ['Читаем список автомобилей.', 'Көліктер тізімі оқылуда.'],
  garageEmpty: ['В гараже пока пусто', 'Гараж әзірге бос'],
  garageEmptyHint: ['Добавьте автомобиль, чтобы сохранять его проверки.', 'Көліктің тексерулерін сақтау үшін оны гаражға қосыңыз.'],
  garageUnavailable: ['Гараж недоступен', 'Гараж қолжетімсіз'],
  garageActive: ['Выбранный автомобиль', 'Таңдалған көлік'],
  garageShowHistory: ['История автомобиля', 'Көлік тарихы'],
  garageClearSelection: ['Снять выбор', 'Таңдауды алып тастау'],
  garageDiagnose: ['Диагностировать', 'Диагностикалау'],
  garageOptions: ['Действия с автомобилем', 'Көлік әрекеттері'],
  garageEdit: ['Редактировать', 'Өңдеу'],
  garageArchive: ['В архив', 'Мұрағатқа жіберу'],
  garageRestore: ['Вернуть из архива', 'Мұрағаттан қайтару'],
  garageArchived: ['Автомобиль перенесён в архив. Его проверки доступны в истории.', 'Көлік мұрағатқа жіберілді. Тексерулері тарихта қолжетімді.'],
  garageRestored: ['Автомобиль возвращён в гараж.', 'Көлік гаражға қайтарылды.'],
  garageSaved: ['Автомобиль сохранён.', 'Көлік сақталды.'],
  historyEarlier: ['Загрузить более ранние проверки', 'Бұрынғы тексерулерді жүктеу'],
  historyNoVehicle: ['Автомобиль не указан', 'Көлік көрсетілмеген'],
  historyUrgent: ['Срочно', 'Шұғыл'],
  historyAttention: ['Нужно внимание', 'Назар аудару қажет'],
  historyLow: ['Низкая срочность', 'Жеделдігі төмен'],
  historyUncertain: ['Недостаточно данных', 'Дерек жеткіліксіз'],
  outcomeHeading: ['Что подтвердилось в сервисе?', 'Сервисте не анықталды?'],
  outcomeHint: ['Запишите итог, чтобы вернуться к нему при повторном симптоме.', 'Белгі қайталанса, қарай алу үшін нәтижені жазып қойыңыз.'],
  outcomeAdd: ['Записать итог', 'Нәтижені жазу'],
  outcomeCause: ['Подтверждённая причина', 'Расталған себеп'],
  outcomeWork: ['Выполненные работы', 'Орындалған жұмыстар'],
  outcomeCost: ['Стоимость, ₸', 'Құны, ₸'],
  outcomeSymptom: ['Что стало с симптомом?', 'Белгі не болды?'],
  outcomeUnknown: ['Пока неизвестно', 'Әзірге белгісіз'],
  outcomeResolved: ['Исчез', 'Жоғалды'],
  outcomePersists: ['Сохранился', 'Әлі бар'],
  outcomeSave: ['Сохранить итог', 'Нәтижені сақтау'],
  outcomeEdit: ['Изменить итог', 'Нәтижені өзгерту'],
  outcomeSaved: ['Итог проверки сохранён.', 'Тексеру нәтижесі сақталды.'],
  modelLoading: ['Загрузка метрик…', 'Көрсеткіштер жүктелуде…'],
  modelLoadingHint: ['Читаем отчёт обучения.', 'Оқыту есебі оқылуда.'],
  edaLoading: ['Загрузка данных…', 'Деректер жүктелуде…'],
  edaUnavailable: ['Отчёт EDA недоступен.', 'EDA есебі қолжетімсіз.'],
  edaReports: ['Обращения', 'Шағымдар'],
  edaCategories: ['Категории', 'Санаттар'],
  edaVehicleGroups: ['Пары «марка и модель»', 'Марка мен модель жұптары'],
  edaDataset: ['Англоязычные обращения NHTSA за {0} годы.', 'NHTSA-ға {0} жылдары түскен ағылшын тіліндегі шағымдар.'],
  edaClassDistribution: ['Распределение категорий', 'Санаттардың таралуы'],
  edaSplits: ['Выборки', 'Деректер жиындары'],
  edaSplit: ['Выборка', 'Деректер жиыны'],
  edaTotal: ['Все выборки', 'Барлық жиындар'],
  edaTrain: ['Обучение', 'Оқыту'],
  edaValidation: ['Валидация', 'Валидация'],
  edaTest: ['Тест', 'Сынақ'],
  edaBeforeCaps: ['До лимита по категориям', 'Санаттарға шек қоюға дейін'],
  edaBeforeCapsHint: ['Распределение после очистки, до ограничения числа обращений в каждой категории.', 'Тазалаудан кейін, әр санаттағы шағым саны шектелгенге дейінгі таралу.'],
  edaSplitHint: ['Выборки разделены по марке и модели. Лимиты на число обращений в каждой категории уменьшают дисбаланс.', 'Жиындар марка мен модель бойынша бөлінген. Әр санаттағы шағым санын шектеу теңгерімсіздікті азайтады.'],
  edaShare: ['Доля', 'Үлес'],
  edaQuality: ['Проверки после очистки', 'Тазалаудан кейінгі тексерулер'],
  edaDuplicates: ['Дубликаты описаний', 'Қайталанған сипаттамалар'],
  edaMissing: ['Записи с пропусками', 'Бос өрістері бар жазбалар'],
  edaOverlap: ['Пары «марка и модель» в нескольких выборках', 'Бірнеше жиында кездесетін марка мен модель жұптары'],
  edaLength: ['Длина очищенных описаний в словах', 'Тазаланған сипаттамалардағы сөз саны'],
  edaLengthSummary: ['Медиана — {0}, среднее — {1}, диапазон — {2}–{3}.', 'Медиана — {0}, орташа мән — {1}, ауқым — {2}–{3}.'],
  modelTitle: ['Классификация по описанию', 'Сипаттама бойынша жіктеу'],
  modelFileUnavailable: ['Файл с метриками пока недоступен.', 'Көрсеткіштер файлы әзірге қолжетімсіз.'],
  accuracy: ['Точность', 'Дәлдік'],
  testReports: ['Тестовые обращения', 'Сынақ шағымдары'],
  trainingReports: ['Обучающие обращения', 'Оқыту шағымдары'],
  modelDetails: ['Модель классифицирует описания по категориям компонентов из обращений NHTSA. Тестовая выборка содержит отдельные сочетания марки и модели.', 'Модель сипаттамаларды NHTSA шағымдарындағы көлік бөлшектері санаттарына жіктейді. Сынақ жинағына марка мен модельдің бөлек жұптары кірген.'],
  modelLanguage: ['Метрики измерены на англоязычных обращениях. Для русского и казахского ввода используются словари фраз. Описания на этих языках также проверяются по локальной базе симптомов.', 'Көрсеткіштер ағылшын тіліндегі шағымдар бойынша есептелген. Орысша және қазақша мәтінге тіркестер сөздіктері қолданылады. Бұл тілдердегі сипаттамалар белгілердің жергілікті базасымен де салыстырылады.'],
  modelCategories: ['Категории компонентов', 'Көлік бөлшектерінің санаттары'],
  modelSource: ['Источник данных NHTSA', 'NHTSA дереккөзі'],
  modelUnavailable: ['Метрики недоступны', 'Көрсеткіштер қолжетімсіз']
};
const pages = {
  diagnosis: 'pageDiagnosis', assistant: 'pageAssistant',
  history: 'pageHistory', garage: 'pageGarage', model: 'pageModel'
};
const kinds = {
  diagnosis: 'kindDiagnosis', dtc: 'kindDtc', audio: 'kindAudio', fuel: 'kindFuel',
  telemetry: 'kindTelemetry', prediction: 'pagePrediction', assistant: 'kindAssistant'
};
const modes = {
  symptoms: 'modeSymptoms', dtc: 'modeDtc', audio: 'modeAudio', fuel: 'modeFuel', telemetry: 'modeTelemetry', lights: 'modeLights'
};
const root = document.documentElement;
const languageSelect = document.getElementById('language-select');
const themeSelect = document.getElementById('theme-select');
const languageKey = 'ai-car-doctor.language';
const themeKey = 'ai-car-doctor.theme';
const garageKey = 'ai-car-doctor.garage-id';
const historyGarageKey = 'ai-car-doctor.history-garage-id';
const supportedLanguages = ['ru', 'kk'];
const supportedThemes = ['dark', 'light'];
const requestedLanguage = new URLSearchParams(location.search).get('lang');
const uiText = JSON.parse(document.getElementById('ui-translations')?.textContent || '{}');
const formExamples = JSON.parse(document.getElementById('form-examples').textContent);
let language = [requestedLanguage, storedPreference(languageKey), root.lang].find(value => supportedLanguages.includes(value)) || 'ru';
let theme = [storedPreference(themeKey), root.dataset.theme].find(value => supportedThemes.includes(value)) || 'light';
const tabs = [...document.querySelectorAll('[data-mode]')];
const results = new Map();
const clarificationEdits = new Map();
const pendingForms = new WeakMap();
const symptomsForm = document.getElementById('symptoms-form');
const assistantForm = document.querySelector('#page-assistant .check-form');
const assistantContextPanel = document.getElementById('assistant-diagnosis-context');
const garageForm = document.getElementById('garage-form');
const garageList = document.getElementById('garage-list');
const garageEditor = document.getElementById('garage-editor');
const garageEditorLabel = document.getElementById('garage-editor-label');
const garageArchive = document.getElementById('garage-archive');
const garageArchiveList = document.getElementById('garage-archive-list');
const garageMessage = document.getElementById('garage-message');
const garageActivePanel = document.getElementById('garage-active-panel');
const garageHistoryFilter = document.getElementById('garage-history-filter');
const vehicleFields = ['make', 'model', 'year', 'engine'];
const garageVehicles = new Map();
const archivedVehicles = new Map();
let garageStatus = 'loading';
let garageRequest = 0;
let editingGarageId;
let activeGarageId = garageId(storedPreference(garageKey));
let historyGarageId = garageId(storedPreference(historyGarageKey));
let manualVehicleInput = false;
let activeVehicleScope;
let initialGarageLoad;
let assistantContext;
let historySelection;
let pageRequest = 0;
let activeMode = 'symptoms';
let activePage = 'diagnosis';

function storedPreference(key) {
  try {
    const cookie = document.cookie.split('; ').find(entry => entry.startsWith(key + '='));
    if (cookie) return cookie.slice(key.length + 1);
  } catch { /* The browser can disallow cookies. */ }
  try { return localStorage.getItem(key); } catch { return null; }
}

function savePreference(key, value) {
  // Local launches use a different port; cookies are shared across those ports.
  try { document.cookie = `${key}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`; } catch { /* Use local storage. */ }
  try { localStorage.setItem(key, value); } catch { /* The current view still uses the selection. */ }
}

function t(key, argument) {
  const value = text[key]?.[language === 'kk' ? 1 : 0] || '';
  if (argument === undefined) return value;
  const values = Array.isArray(argument) ? argument : [argument];
  return value.replace(/\{(\d)\}/g, (match, index) => values[index] ?? match);
}

function translateMarkup(scope = document) {
  const dictionary = uiText[language] || {};
  const attributes = [
    ['data-i18n', null], ['data-i18n-placeholder', 'placeholder'], ['data-i18n-aria-label', 'aria-label'],
    ['data-i18n-title', 'title']
  ];
  for (const [marker, attribute] of attributes) {
    for (const item of scope.querySelectorAll(`[${marker}]`)) {
      const value = dictionary[item.getAttribute(marker)];
      if (typeof value !== 'string') continue;
      if (attribute) item.setAttribute(attribute, value);
      else item.textContent = value;
    }
  }
}

function showEmpty(container, title, caption, iconName) {
  const view = element('div', 'empty');
  view.append(icon(iconName, 'empty-icon'), element('h3', '', title), element('p', '', caption));
  container.replaceChildren(view);
}

function sourceLink(label, url) {
  try {
    const target = new URL(url);
    if (target.protocol !== 'https:') return null;
    const link = element('a', 'source-link', label);
    link.href = target.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  } catch {
    return null;
  }
}

const formats = Object.fromEntries([['ru', 'ru-RU'], ['kk', 'kk-KZ']].map(([key, locale]) => [key, {
  number: new Intl.NumberFormat(locale, {maximumFractionDigits: 2}),
  metric: new Intl.NumberFormat(locale, {maximumFractionDigits: 3}),
  percent: new Intl.NumberFormat(locale, {style: 'percent', maximumFractionDigits: 2}),
  date: new Intl.DateTimeFormat(locale, {year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'})
}]));
const number = (value, unit = '') => Number.isFinite(value) ? formats[language].number.format(value) + unit : '—';
const percent = value => Number.isFinite(value) ? formats[language].percent.format(value) : '—';

function list(values) {
  const items = element('ul', '');
  values.forEach(value => items.append(element('li', '', value)));
  return items;
}

function metrics(values) {
  const root = element('dl', 'metrics');
  values.forEach(([label, value]) => {
    const entry = element('div', '');
    entry.append(element('dt', '', label), element('dd', '', value));
    root.append(entry);
  });
  return root;
}

function recommendation(body, content) {
  if (!content) return;
  const root = element('div', 'recommendation');
  root.append(element('h4', '', t('checkpoints')), element('p', '', content));
  body.append(root);
}

function plot(values, label, waveform = false, highlights = []) {
  const data = values.filter(Number.isFinite);
  if (data.length < 2) return element('p', 'plot-label', t('needMeasurements'));
  const figure = element('div', '');
  const canvas = element('canvas', 'plot');
  canvas.width = 640;
  canvas.height = 164;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  figure.append(canvas, element('p', 'plot-label', label));
  const ctx = canvas.getContext('2d');
  if (!ctx) return figure;
  const width = canvas.width;
  const height = canvas.height;
  const pad = 14;
  const colors = getComputedStyle(root);
  ctx.strokeStyle = colors.getPropertyValue('--plot-grid').trim() || '#756285';
  for (const fraction of [.25, .5, .75]) {
    ctx.beginPath();
    ctx.moveTo(pad, height * fraction);
    ctx.lineTo(width - pad, height * fraction);
    ctx.stroke();
  }
  ctx.strokeStyle = colors.getPropertyValue('--plot-stroke').trim() || '#a780f2';
  ctx.lineWidth = 3;
  ctx.beginPath();
  let low = data[0];
  let high = data[0];
  for (const value of data) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (low === high) high = low + 1;
  data.forEach((value, index) => {
    const x = pad + index * (width - 2 * pad) / (data.length - 1);
    if (waveform) {
      const offset = Math.min(Math.abs(value), 1) * (height / 2 - pad);
      ctx.moveTo(x, height / 2 - offset);
      ctx.lineTo(x, height / 2 + offset);
    } else {
      const y = height - pad - (value - low) / (high - low) * (height - 2 * pad);
      if (index) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  });
  ctx.stroke();
  if (highlights.length && !waveform) {
    ctx.fillStyle = colors.getPropertyValue('--danger').trim() || '#e5484d';
    for (const index of highlights) {
      if (!Number.isFinite(data[index])) continue;
      const x = pad + index * (width - 2 * pad) / (data.length - 1);
      const y = height - pad - (data[index] - low) / (high - low) * (height - 2 * pad);
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return figure;
}

function explanation(body, result) {
  if (result.confidence) {
    const key = {high: 'confidenceHigh', medium: 'confidenceMedium', low: 'confidenceLow'}[result.confidence];
    body.append(element('p', 'confidence confidence-' + result.confidence, t('confidence', t(key))));
  }
  if (!result.explanation?.length) return;
  const section = element('section', 'explanation');
  section.append(element('h4', '', t('whyModel')));
  const chips = element('div', 'word-chips');
  const strongest = result.explanation[0].weight || 1;
  for (const item of result.explanation) {
    const chip = element('span', 'word-chip', item.term);
    chip.style.setProperty('--strength', Math.max(0.25, Math.min(1, item.weight / strongest)).toFixed(2));
    chip.title = `${item.feature} · ${item.weight}`;
    chips.append(chip);
  }
  section.append(chips, element('p', 'hint', t('whyModelHint')));
  body.append(section);
}

function repairEstimate(body, estimate) {
  if (!estimate) return;
  const money = value => formats[language].number.format(value) + ' ₸';
  const section = element('section', 'repair');
  section.append(element('h4', '', t('repairHeading')));
  const drive = {no: 'driveNo', short: 'driveShort', ok: 'driveOk'}[estimate.drive];
  const values = [
    [t('repairCost'), `${money(estimate.min_kzt)} – ${money(estimate.max_kzt)}`],
    [t('repairDays'), estimate.days + t('daysUnit')],
  ];
  if (drive) values.push([t('repairDrive'), t(drive)]);
  section.append(metrics(values));
  section.append(element('p', 'hint', t('repairNote') + (estimate.premium ? ' ' + t('repairPremium') : '')));
  body.append(section);
}

function renderSources(body, sources) {
  if (!sources?.length) return;
  const links = element('ul', '');
  for (const source of sources) {
    const link = sourceLink(source.label || t('sourceLink'), source.url);
    if (link) {
      const item = element('li', '');
      item.append(link);
      links.append(item);
    }
  }
  if (links.childElementCount) body.append(links);
}

function addDtc(body, result) {
  const title = [result.code, result.title].filter(Boolean).join(' · ');
  body.append(element('h3', '', title || t('kindDtc')));
  if (result.summary) body.append(element('p', '', result.summary));
  if (result.checkpoints?.length) body.append(list(result.checkpoints));
  recommendation(body, result.recommendation);
  renderSources(body, result.sources);
}

function vehicleTitle(record) {
  const {make, model, year, engine} = record?.vehicle || {};
  return [[make, model].filter(Boolean).join(' '), year ? year + t('yearSuffix') : '', engine].filter(Boolean).join(' · ');
}

function garageId(value) {
  const id = typeof value === 'string' || typeof value === 'number' ? Number(value) : NaN;
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

function vehicleText(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function garageModelName(profile) {
  return [profile.vehicle.make, profile.vehicle.model].filter(Boolean).join(' ');
}

function garageDisplayName(profile) {
  return profile.name || garageModelName(profile);
}

function garageDistinction(profile) {
  const duplicate = [...garageVehicles.values()].some(other => other.id !== profile.id &&
    vehicleText(garageDisplayName(profile)) === vehicleText(garageDisplayName(other)) &&
    vehicleFields.every(field => vehicleText(profile.vehicle[field]) === vehicleText(other.vehicle[field])));
  return duplicate ? '#' + profile.id : '';
}

function garageHistoryLabel(profile, record = profile) {
  const nickname = vehicleText(profile.name) !== vehicleText(garageModelName(profile)) ? profile.name : '';
  return [nickname, vehicleTitle(record), garageDistinction(profile)].filter(Boolean).join(' · ');
}

function recordVehicleTitle(record) {
  const profile = garageVehicles.get(record?.garage_id) || archivedVehicles.get(record?.garage_id);
  return profile ? garageHistoryLabel(profile, record) : vehicleTitle(record);
}

function fillSymptomVehicle(vehicle) {
  if (!symptomsForm) return;
  for (const field of vehicleFields) symptomsForm.elements.namedItem(field).value = vehicle[field] ?? '';
  populateModels();
}

function activeVehicle() {
  const profile = garageVehicles.get(activeGarageId);
  const vehicle = profile?.vehicle || Object.fromEntries(vehicleFields.map(name => [
    name, symptomsForm?.elements.namedItem(name)?.value.trim() || ''
  ]).filter(([, value]) => value));
  const scope = JSON.stringify([profile?.id ?? null, ...vehicleFields.map(name => vehicleText(vehicle[name]))]);
  return {vehicle, garageId: profile?.id, scope};
}

function renderActiveVehicleLabel() {
  const label = document.getElementById('diagnostic-vehicle-label');
  if (!label) return;
  const {vehicle, garageId: id} = activeVehicle();
  const profile = garageVehicles.get(id);
  const title = profile ? garageHistoryLabel(profile) : vehicleTitle({vehicle});
  label.textContent = title || uiText[language].vehicle_choice_empty;
}

function vehicleChanged(source) {
  const selection = activeVehicle();
  if (activeVehicleScope === selection.scope) return;
  activeVehicleScope = selection.scope;
  if (assistantContext) {
    assistantContext = undefined;
    pendingForms.get(assistantForm)?.controller.abort();
    results.delete('assistant');
  }
  window.dispatchEvent(new CustomEvent('acd:vehicle', {detail: {source, ...selection}}));
  renderCurrentResults();
}

function matchesSymptomVehicle(profile) {
  return vehicleFields.every(field => vehicleText(symptomsForm.elements.namedItem(field).value) === vehicleText(profile.vehicle[field]));
}

function selectGarageVehicle(profile, source = 'garage') {
  activeGarageId = profile?.id;
  savePreference(garageKey, activeGarageId ? String(activeGarageId) : '');
  if (profile) fillSymptomVehicle(profile.vehicle);
  vehicleChanged(source);
  renderGarage();
  renderCurrentResults();
}

function syncManualVehicle(source = 'form') {
  manualVehicleInput = true;
  const profile = garageVehicles.get(activeGarageId);
  if (profile && !matchesSymptomVehicle(profile)) selectGarageVehicle(undefined, source);
  else vehicleChanged(source);
}

function setShowroomVehicle(vehicle) {
  fillSymptomVehicle(vehicle);
  syncManualVehicle('showroom');
  renderCurrentResults();
}

function renderGarageActivePanel() {
  if (!garageActivePanel) return;
  const profile = garageVehicles.get(activeGarageId);
  garageActivePanel.hidden = !profile;
  if (!profile) {
    delete garageActivePanel.dataset.garageId;
    garageActivePanel.replaceChildren();
    return;
  }
  garageActivePanel.dataset.garageId = profile.id;
  const summary = element('div', 'garage-active-summary');
  summary.append(element('h3', '', t('garageActive')), element('p', '', garageHistoryLabel(profile)));
  const clear = element('button', 'text-button', t('garageClearSelection'));
  clear.type = 'button';
  clear.addEventListener('click', () => {
    selectGarageVehicle();
    symptomsForm?.elements.namedItem('make').focus({preventScroll: true});
  });
  const actions = element('div', 'garage-active-actions');
  actions.append(clear);
  garageActivePanel.replaceChildren(summary, actions);
}

function renderGarageHistoryFilter() {
  if (!garageHistoryFilter) return;
  const all = garageHistoryFilter.options[0] || new Option('', '');
  const options = [...garageVehicles.values(), ...archivedVehicles.values()].map(profile => (
    new Option(garageHistoryLabel(profile), profile.id)
  ));
  garageHistoryFilter.replaceChildren(all, ...options);
  garageHistoryFilter.value = historyGarageId ? String(historyGarageId) : '';
}

function selectHistoryGarage(id) {
  if (id !== historyGarageId) historySelection = undefined;
  historyGarageId = id;
  savePreference(historyGarageKey, id ? String(id) : '');
  renderGarageHistoryFilter();
  if (location.hash === '#history') openPage(false);
  else location.hash = 'history';
}

function renderGarage() {
  renderGarageActivePanel();
  renderGarageHistoryFilter();
  window.dispatchEvent(new CustomEvent('acd:garage', {detail: {vehicles: [...garageVehicles.values()], activeId: activeGarageId, status: garageStatus}}));
  if (!garageList) return;
  if (garageArchive && garageArchiveList) {
    garageArchive.hidden = archivedVehicles.size === 0;
    garageArchiveList.replaceChildren(...[...archivedVehicles.values()].map(profile => {
      const card = element('article', 'garage-vehicle');
      const actions = element('div', 'garage-vehicle-actions');
      const restore = garageMenuButton(t('garageRestore'), button => changeGarageArchive(profile, false, button));
      const checks = garageMenuButton(t('garageShowHistory'), () => selectHistoryGarage(profile.id));
      actions.append(restore, checks);
      card.append(element('h3', '', garageHistoryLabel(profile)), actions);
      return card;
    }));
  }
  if (!garageVehicles.size) {
    if (garageStatus === 'loading') showEmpty(garageList, t('garageLoading'), t('garageLoadingHint'), 'car');
    else if (garageStatus === 'error') showEmpty(garageList, t('garageUnavailable'), t('connectionError'), 'info');
    else showEmpty(garageList, t('garageEmpty'), t('garageEmptyHint'), 'car');
    return;
  }
  const cards = [];
  for (const profile of garageVehicles.values()) {
    const active = profile.id === activeGarageId;
    const card = element('article', active ? 'garage-vehicle garage-vehicle-active' : 'garage-vehicle');
    card.dataset.garageId = profile.id;
    const header = element('header', 'garage-vehicle-head');
    const title = [garageDisplayName(profile), garageDistinction(profile)].filter(Boolean).join(' · ');
    header.append(element('h3', '', title));
    if (active) header.append(element('span', 'garage-vehicle-badge', t('garageActive')));
    const actions = element('div', 'garage-vehicle-actions');
    const choose = element('button', 'primary garage-select', t('garageDiagnose'));
    choose.type = 'button';
    choose.addEventListener('click', () => {
      selectGarageVehicle(profile);
      window.ACD.openDiagnosticForm?.();
    });
    const menu = element('details', 'garage-vehicle-menu');
    const menuLabel = element('summary', 'secondary', '⋯');
    menuLabel.setAttribute('aria-label', t('garageOptions'));
    const options = element('div', 'garage-vehicle-options');
    options.append(
      garageMenuButton(t('garageShowHistory'), () => selectHistoryGarage(profile.id)),
      garageMenuButton(t('garageEdit'), () => openGarageEditor(profile)),
      garageMenuButton(t('garageArchive'), button => changeGarageArchive(profile, true, button)),
    );
    menu.append(menuLabel, options);
    actions.append(choose, menu);
    const details = vehicleTitle(profile);
    card.append(header);
    if (details !== title) card.append(element('p', 'garage-vehicle-details', details));
    card.append(actions);
    cards.push(card);
  }
  garageList.replaceChildren(...cards);
}

function garageMenuButton(label, action) {
  const button = element('button', 'text-button', label);
  button.type = 'button';
  button.addEventListener('click', () => {
    const menu = button.closest('.garage-vehicle-menu');
    if (menu) menu.open = false;
    action(button);
  });
  return button;
}

function showGarageMessage(message, error = false) {
  garageMessage.hidden = !message;
  garageMessage.textContent = message;
  garageMessage.classList.toggle('error', error);
}

function openGarageEditor(profile) {
  editingGarageId = profile?.id;
  garageForm.reset();
  garageForm.querySelector('.error').hidden = true;
  garageEditorLabel.dataset.i18n = profile ? 'garage_edit_title' : 'garage_add_title';
  translateMarkup(garageEditor);
  garageEditor.open = Boolean(profile);
  if (!profile) return;
  for (const field of [...vehicleFields, 'name']) {
    garageForm.elements.namedItem(field).value = field === 'name' ? profile.name : profile.vehicle[field] ?? '';
  }
  populateModels();
  garageForm.elements.namedItem('make').focus();
}

garageEditor?.addEventListener('toggle', () => {
  if (!garageEditor.open && editingGarageId && !garageForm.querySelector('[type="submit"]').disabled) openGarageEditor();
});
document.getElementById('garage-editor-cancel')?.addEventListener('click', () => {
  openGarageEditor();
  garageEditorLabel.focus();
});

async function changeGarageArchive(profile, archived, button) {
  button.disabled = true;
  showGarageMessage('');
  try {
    const {vehicle} = await api('garage/' + profile.id, {...jsonPost({archived}), method: 'PATCH'});
    const from = archived ? garageVehicles : archivedVehicles;
    const to = archived ? archivedVehicles : garageVehicles;
    from.delete(vehicle.id);
    to.set(vehicle.id, vehicle);
    if (archived && editingGarageId === vehicle.id) openGarageEditor();
    if (archived && activeGarageId === vehicle.id) {
      fillSymptomVehicle({});
      selectGarageVehicle();
    }
    renderGarage();
    showGarageMessage(t(archived ? 'garageArchived' : 'garageRestored'));
    void loadGarage();
  } catch (failure) {
    showGarageMessage(failure.message, true);
  } finally {
    button.disabled = false;
  }
}

async function loadGarage() {
  if (!garageForm) return;
  const requestId = ++garageRequest;
  try {
    const {vehicles, archived = []} = await api('garage');
    if (requestId !== garageRequest) return;
    const canRestore = !garageVehicles.has(activeGarageId);
    garageVehicles.clear();
    for (const profile of vehicles) garageVehicles.set(profile.id, profile);
    archivedVehicles.clear();
    for (const profile of archived) archivedVehicles.set(profile.id, profile);
    garageStatus = 'ready';
    if (historyGarageId && !garageVehicles.has(historyGarageId) && !archivedVehicles.has(historyGarageId)) {
      selectHistoryGarage(undefined);
    }
    const profile = garageVehicles.get(activeGarageId);
    if (activeGarageId && (!profile || (manualVehicleInput && !matchesSymptomVehicle(profile)))) selectGarageVehicle();
    else if (profile && canRestore) {
      fillSymptomVehicle(profile.vehicle);
      vehicleChanged('garage');
    }
  } catch {
    if (requestId !== garageRequest) return;
    garageStatus = 'error';
  }
  renderGarage();
}

garageForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const submit = garageForm.querySelector('button[type=submit]');
  if (submit.disabled) return;
  const error = garageForm.querySelector('.error');
  const original = [...submit.childNodes];
  const editId = editingGarageId;
  const requestLanguage = language;
  submit.disabled = true;
  submit.dataset.processing = '';
  submit.textContent = t('processing');
  error.hidden = true;
  try {
    const request = jsonPost(Object.fromEntries(new FormData(garageForm)));
    if (editId) request.method = 'PATCH';
    const {vehicle: profile} = await api(editId ? 'garage/' + editId : 'garage', request);
    garageVehicles.set(profile.id, profile);
    garageStatus = 'ready';
    openGarageEditor();
    if (editId && profile.id === activeGarageId) selectGarageVehicle(profile);
    renderGarage();
    showGarageMessage(t('garageSaved'));
    void loadGarage();
  } catch (failure) {
    error.textContent = requestLanguage === language ? failure.message : t('serverError');
    error.hidden = false;
  } finally {
    submit.disabled = false;
    delete submit.dataset.processing;
    submit.replaceChildren(...original);
    translateMarkup(submit);
  }
});

function renderKnowledge(body, matches) {
  if (!matches?.length) return;
  const knowledge = element('section', 'knowledge-results');
  knowledge.append(element('h3', '', t('knowledgeHeading')));
  for (const match of matches) {
    const card = element('section', 'knowledge-card candidate');
    const header = element('header', 'candidate-header');
    header.append(element('h4', '', match.title));
    if (match.urgency) {
      const urgency = element('span', 'knowledge-urgency', t('urgency', match.urgency));
      if (match.level) urgency.dataset.urgency = match.level;
      header.append(urgency);
    }
    card.append(header);
    const context = [match.system, match.applicability].filter(Boolean).join(' · ');
    if (context) card.append(element('p', 'knowledge-system', context));
    if (match.causes?.length) card.append(element('h5', 'knowledge-label', t('possibleCauses')), list(match.causes));
    if (match.checks?.length) card.append(element('h5', 'knowledge-label', t('checkpoints')), list(match.checks));
    knowledge.append(card);
  }
  body.append(knowledge);
}

function describe(label, value) {
  const pair = element('div');
  pair.append(element('dt', '', label), element('dd', '', value));
  return pair;
}

function describeClarifications(answers) {
  const summary = element('dl', 'clarification-answers');
  for (const answer of answers) summary.append(describe(answer.prompt, answer.label));
  return summary;
}

function renderDiagnosisActions(body, result, record) {
  if (!Number.isSafeInteger(record?.id) || record.id < 1) return;
  const actions = element('div', 'diagnosis-actions');
  const discuss = element('button', 'primary discuss-result');
  discuss.type = 'button';
  discuss.append(icon('message'), element('span', '', t('discussResult')));
  discuss.addEventListener('click', () => startDiscussion(record, result));
  actions.append(discuss);
  body.append(actions);

  const questions = result.clarifications || [];
  const answers = result.clarification_answers || [];
  if (!questions.length && !answers.length) return;
  const section = element('section', 'clarification-card');
  if (answers.length) {
    section.append(element('h3', '', t('clarificationSaved')), describeClarifications(answers));
  }
  if (questions.length) {
    section.append(element('h3', '', t('clarificationHeading')), element('p', '', t('clarificationHint')),
      clarificationForm(record, questions));
  }
  body.append(section);
}

function clarificationForm(record, questions) {
  let state = clarificationEdits.get(record.id);
  if (!state) {
    state = {choices: new Map(), pending: false};
    clarificationEdits.set(record.id, state);
  }
  const form = element('form', 'clarification-form');
  const selects = [];
  const apply = element('button', 'primary clarification-apply');
  apply.type = 'submit';
  const error = element('p', 'error clarification-error');
  error.setAttribute('role', 'alert');

  function updateControls() {
    for (const select of selects) select.disabled = state.pending;
    apply.disabled = state.pending || !state.choices.size;
    apply.textContent = t(state.pending ? 'processing' : 'clarificationApply');
    apply.toggleAttribute('data-processing', state.pending);
    error.hidden = !state.error || state.error.language !== language;
    error.textContent = error.hidden ? '' : state.error.message;
  }

  for (const question of questions) {
    const label = element('label', 'clarification-field');
    const select = element('select', 'clarification-select');
    select.name = question.id;
    select.append(new Option(t('clarificationOption'), ''));
    for (const choice of question.choices) select.append(new Option(choice.label, choice.id));
    select.value = state.choices.get(question.id) ?? '';
    select.addEventListener('change', () => {
      if (select.value) state.choices.set(question.id, select.value);
      else state.choices.delete(question.id);
      state.error = undefined;
      updateControls();
    });
    label.append(element('span', '', question.prompt), select);
    selects.push(select);
    form.append(label);
  }
  form.append(apply, error);
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (state.pending || !state.choices.size) return;
    void refineDiagnosis(record, state, form, updateControls);
  });
  updateControls();
  return form;
}

async function refineDiagnosis(record, state, form, updateControls) {
  const requestLanguage = language;
  const returnFocus = form.contains(document.activeElement);
  const input = record.input || {};
  const payload = {
    ...record.vehicle, symptoms: input.symptoms || '', additional: input.additional || '', dtc: input.dtc || '',
    clarification_answers: {...input.clarification_answers, ...Object.fromEntries(state.choices)}
  };
  if (record.garage_id) payload.garage_id = record.garage_id;
  state.pending = true;
  state.error = undefined;
  updateControls();
  try {
    const saved = await api('diagnose', jsonPost(payload));
    if (!saved.record?.id || !saved.result) throw new Error(t('serverError'));
    const canRestoreFocus = returnFocus && (form.contains(document.activeElement) || document.activeElement === document.body);
    const previous = results.get('symptoms');
    if (previous?.record?.id === record.id) results.set('symptoms', {...previous, ...saved});
    const refreshHistory = historySelection?.id === record.id;
    if (refreshHistory) historySelection = saved.record;
    clarificationEdits.delete(record.id);
    renderCurrentResults();
    if (activePage === 'history' && refreshHistory) await showHistory(++pageRequest);
    if (requestLanguage !== language) await refreshResults();
    const visible = visibleDiagnosis();
    if (canRestoreFocus && visible?.record?.id === saved.record.id && document.activeElement === document.body) {
      const heading = document.querySelector(`#result-${visible.panel} .output h3`);
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({preventScroll: true});
      }
    }
  } catch (failure) {
    state.error = {language, message: requestLanguage === language ? failure.message : t('serverError')};
  } finally {
    state.pending = false;
    updateControls();
    if (state.error && !form.isConnected && visibleDiagnosis()?.record?.id === record.id) renderCurrentResults();
  }
}

function visibleDiagnosis() {
  if (activePage === 'history') return {panel: 'history', record: historySelection};
  if (activePage === 'diagnosis') {
    const saved = results.get(activeMode);
    if (saved && resultForActiveVehicle('diagnosis', saved)) return {panel: 'diagnosis', record: saved.record};
  }
}

function diagnosisContext(record, result = record.result) {
  const {input = {}, vehicle, id, kind} = record;
  const findings = result.knowledge?.length ? result.knowledge : result.candidates || [];
  const findingTitles = findings.map(item => item.title || item.label).filter(Boolean);
  if (kind === 'dtc' && result.title) findingTitles.push(result.title);
  return {
    id, vehicle, symptoms: input.symptoms, additional: input.additional, dtc: result.dtc?.code || result.code || input.dtc,
    finding_titles: findingTitles,
    clarification_answers: result.clarification_answers || []
  };
}

function renderAssistantContext() {
  if (!assistantContextPanel) return;
  assistantContextPanel.hidden = !assistantContext;
  if (!assistantContext) {
    assistantContextPanel.replaceChildren();
    delete assistantContextPanel.dataset.diagnosisId;
    return;
  }
  const {id, symptoms, additional, dtc, finding_titles, clarification_answers} = assistantContext;
  const keepOpen = assistantContextPanel.dataset.diagnosisId === String(id) && assistantContextPanel.querySelector('details')?.open;
  assistantContextPanel.dataset.diagnosisId = id;
  const heading = element('div', 'diagnosis-context-heading');
  const remove = element('button', 'text-button diagnosis-context-remove', t('assistantContextRemove'));
  remove.type = 'button';
  remove.addEventListener('click', clearDiscussion);
  heading.append(element('h3', '', t('assistantContext')), remove);
  const context = [heading];
  const vehicle = vehicleTitle(assistantContext);
  if (vehicle) context.push(element('p', 'result-vehicle', vehicle));

  const specifics = element('dl', 'diagnosis-context-values');
  if (symptoms) specifics.append(describe(t('assistantContextSymptoms'), symptoms));
  if (additional) specifics.append(describe(t('assistantContextAdditional'), additional));
  if (dtc) specifics.append(describe(t('kindDtc'), dtc));
  const details = element('details', 'diagnosis-context-details');
  details.open = Boolean(keepOpen);
  details.append(element('summary', '', t('assistantContextDetails')));
  if (specifics.childElementCount) details.append(specifics);
  if (finding_titles?.length) details.append(element('h4', '', t('assistantContextFindings')), list(finding_titles));
  if (clarification_answers?.length) {
    details.append(element('h4', '', t('clarificationSaved')), describeClarifications(clarification_answers));
  }
  if (details.childElementCount > 1) context.push(details);
  assistantContextPanel.replaceChildren(...context);
}

function startDiscussion(record, result) {
  assistantContext = diagnosisContext(record, result);
  results.delete('assistant');
  renderAssistantContext();
  if (location.hash !== '#assistant') {
    location.hash = 'assistant';
    openPage(false);
  }
  const issue = assistantForm.elements.namedItem('issue');
  issue.value = t('discussQuestion');
  assistantForm.requestSubmit();
  issue.focus({preventScroll: true});
}

function clearDiscussion() {
  assistantContext = undefined;
  pendingForms.get(assistantForm)?.controller.abort();
  results.delete('assistant');
  assistantForm.querySelector('.error').hidden = true;
  renderCurrentResults();
  assistantForm.elements.namedItem('issue').focus({preventScroll: true});
}

function renderResult(container, kind, result, record) {
  const body = element('div', 'output');
  const vehicle = recordVehicleTitle(record);
  if (vehicle) body.append(element('p', 'result-vehicle', vehicle));

  if (kind === 'diagnosis') {
    const urgent = result.knowledge?.some(match => match.level === 'high');
    if (!urgent) renderDiagnosisActions(body, result, record);
    renderKnowledge(body, result.knowledge);
    if (urgent) renderDiagnosisActions(body, result, record);
    const hasCategories = Boolean(result.candidates?.length);
    const hasOtherResults = Boolean(result.knowledge?.length || result.dtc);
    if (hasCategories || !hasOtherResults) {
      const heading = hasCategories ? 'candidateHeading' :
        result.status === 'unavailable' ? 'diagnosisUnavailable' : 'diagnosisDetails';
      body.append(element('h3', '', t(heading)));
    }
    for (const candidate of result.candidates || []) {
      const section = element('section', 'candidate');
      const heading = element('header', 'candidate-header');
      const score = element('span', '', percent(candidate.score));
      score.title = t('candidateScore');
      heading.append(element('strong', '', candidate.label), score);
      const track = element('div', 'probability-track');
      track.setAttribute('aria-hidden', 'true');
      const fill = element('span', '');
      fill.style.width = Math.max(0, Math.min(candidate.score * 100, 100)) + '%';
      track.append(fill);
      section.append(heading, track);
      if (candidate.description) section.append(element('p', '', candidate.description));
      if (candidate.checks?.length) section.append(list(candidate.checks));
      body.append(section);
    }
    if (hasCategories) explanation(body, result);
    if (result.note && (hasCategories || !hasOtherResults)) body.append(element('p', '', result.note));
    repairEstimate(body, result.repair);
    if (result.vehicle_note) body.append(element('p', '', result.vehicle_note));
    if (result.dtc) addDtc(body, result.dtc);
  } else if (kind === 'dtc') {
    addDtc(body, result);
    renderDiagnosisActions(body, result, record);
  } else {
    body.append(element('h3', '', result.title || t(kinds[kind] || 'check')));
    if (result.summary) body.append(element('p', '', result.summary));
    if (kind === 'assistant') {
      renderKnowledge(body, result.knowledge);
      if (result.dtc) addDtc(body, result.dtc);
    }
    if (kind === 'audio') {
      body.append(metrics([
        [t('duration'), number(result.duration_seconds, ' с')],
        [t('sampleRate'), number(result.sample_rate_hz, ' Гц')],
        [t('channels'), number(result.channels)], [t('dominantFrequency'), number(result.dominant_frequency_hz, ' Гц')],
        [t('rmsLevel'), number(result.rms_dbfs, ' dBFS')], [t('peakLevel'), number(result.peak_dbfs, ' dBFS')]
      ]));
      if (result.waveform?.length) body.append(plot(result.waveform, t('waveformLabel'), true));
    } else if (kind === 'fuel') {
      body.append(metrics([
        [t('currentFuel'), number(result.actual, ' л/100 км')],
        [t(result.baseline_source === 'history' ? 'historicalFuel' : 'normalFuel'), number(result.baseline, ' л/100 км')],
        [t('change'), number(result.delta_pct, ' %')]
      ]));
      if (result.history?.length > 1) body.append(plot(result.history, t('fuelPlot')));
    } else if (kind === 'telemetry') {
      renderTelemetryTrip(body, result, record);
    } else if (kind === 'prediction') {
      renderTrendMetrics(body, result);
    }
    if (result.checkpoints?.length) body.append(list(result.checkpoints));
    recommendation(body, result.recommendation);
    renderSources(body, result.sources);
  }
  container.replaceChildren(body);
  if (container.id === 'result-diagnosis' && (kind === 'diagnosis' || kind === 'dtc')) {
    window.dispatchEvent(new CustomEvent('acd:diagnosis', {detail: {kind, result, record, output: body}}));
  }
}

function renderTrendMetrics(container, result) {
  if (!Number.isFinite(result.projected_c)) return;
  container.append(metrics([
    [t('latestMeasurement'), number(result.current_c, ' °C')],
    [t('horizon', number(result.horizon_seconds, ' с')), number(result.projected_c, ' °C')],
    [t('trend'), number(result.slope_c_per_min, ' °C/мин')],
  ]));
  const method = element('details', 'trip-method');
  method.append(element('summary', '', t('trendMethod')), element('p', 'hint', t('trendScope')));
  if (Number.isFinite(result.r_squared)) method.append(metrics([['R²', number(result.r_squared)]]));
  container.append(method);
}

function renderTripChart(container, result) {
  const parts = [];
  const indices = result.anomalies?.indices || [];
  const samples = result.samples || [];
  if (samples.length) {
    parts.push(plot(samples.map(sample => sample.coolant_c), t('temperaturePlot'), false, indices));
  }
  if (indices.length) {
    const readings = element('details', 'trip-readings');
    const unusual = indices.flatMap(index => {
      const sample = samples[index];
      if (!sample) return [];
      const time = new Date(sample.timestamp);
      return [[
        Number.isFinite(time.getTime()) ? formats[language].date.format(time) : t('anomalyRow', index + 1),
        number(sample.coolant_c, ' °C'), number(sample.rpm, t('rpm')), number(sample.speed_kmh, t('speedUnit')),
      ].join(' · ')];
    });
    if (unusual.length) {
      readings.append(element('summary', '', t('tripUnusualReadings', unusual.length)), list(unusual));
      parts.push(readings);
    }
  } else if (result.anomalies?.status === 'ok') parts.push(element('p', 'hint', t('anomaliesNone')));
  else if (result.anomalies?.status === 'insufficient') parts.push(element('p', 'hint', t('anomaliesFew')));
  const trend = result.prediction;
  if (trend) {
    const details = element('details', 'trip-trend');
    details.append(element('summary', '', t('temperatureTrend')));
    if (trend.summary) details.append(element('p', '', trend.summary));
    renderTrendMetrics(details, trend);
    recommendation(details, trend.recommendation);
    parts.push(details);
  }
  container.replaceChildren(...parts);
}

function renderTelemetryTrip(body, result, record) {
  const date = new Date(record?.created_at);
  const metadata = [
    record?.input?.filename,
    Number.isFinite(date.getTime()) ? formats[language].date.format(date) : '',
  ].filter(Boolean).join(' · ');
  if (metadata) body.append(element('p', 'trip-meta', metadata));
  const latest = result.latest || {};
  body.append(metrics([
    [t('measurements'), number(result.sample_count)], [t('temperature'), number(latest.coolant_c, ' °C')],
    [t('revolutions'), number(latest.rpm, t('rpm'))], [t('speed'), number(latest.speed_kmh, t('speedUnit'))]
  ]));
  const chart = element('section', 'trip-analysis');
  body.append(chart);
  if (result.samples?.length || !record?.id) {
    renderTripChart(chart, result);
    return;
  }
  const pending = element('p', 'hint', t('tripLoading'));
  pending.setAttribute('role', 'status');
  chart.append(pending);
  void api(`history/${record.id}`).then(({item}) => {
    if (chart.isConnected) renderTripChart(chart, item.result);
  }).catch(() => {
    if (!chart.isConnected) return;
    renderTripChart(chart, result);
    chart.prepend(element('p', 'hint', t('tripSamplesUnavailable')));
  });
}

function selectMode(mode) {
  const target = tabs.find(tab => tab.dataset.mode === mode);
  if (target?.closest('#advanced-tabs[hidden]')) window.dispatchEvent(new Event('acd:open-tools'));
  activeMode = mode;
  for (const tab of tabs) {
    const selected = tab.dataset.mode === mode;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
  }
  renderCurrentResults();
}

for (const tab of tabs) {
  tab.addEventListener('click', () => selectMode(tab.dataset.mode));
  tab.addEventListener('keydown', event => {
    const available = tabs.filter(item => !item.closest('[hidden]'));
    const index = available.indexOf(tab);
    const length = available.length;
    const adjacent = {ArrowLeft: (index + length - 1) % length, ArrowRight: (index + 1) % length, Home: 0, End: length - 1};
    const next = adjacent[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    available[next].focus();
    selectMode(available[next].dataset.mode);
  });
}

function readError(data) {
  return typeof data.error === 'string' ? data.error : t('serverError');
}

async function api(endpoint, options = {}) {
  let response;
  const headers = new Headers(options.headers);
  headers.set('Accept-Language', language);
  try {
    response = await fetch('/api/' + endpoint, {...options, headers});
  } catch {
    throw new Error(t('connectionError'));
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(readError(data));
  return data;
}

function jsonPost(values) {
  return {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(values)};
}

const outputPanels = {
  diagnosis: ['emptyDiagnosis', () => modes[activeMode], 'activity'],
  assistant: ['emptyAssistant', () => 'emptyAssistantHint', 'message']
};

function resultForActiveVehicle(destination, saved) {
  if (destination === 'assistant' && saved.linkedId) return saved.linkedId === assistantContext?.id;
  return saved.vehicleScope === activeVehicle().scope;
}

function renderCurrentResults() {
  renderActiveVehicleLabel();
  for (const [destination, [title, hint, iconName]] of Object.entries(outputPanels)) {
    const container = document.getElementById('result-' + destination);
    const mode = destination === 'diagnosis' ? activeMode : destination;
    const saved = results.get(mode);
    if (destination === 'diagnosis' && (!(mode === 'symptoms' || mode === 'dtc') ||
        !saved || !resultForActiveVehicle(destination, saved))) {
      window.dispatchEvent(new CustomEvent('acd:diagnosis', {detail: {mode}}));
    }
    if (destination === 'diagnosis' && mode === 'lights' && window.ACD?.renderLights) {
      window.ACD.renderLights(container);
      continue;
    }
    if (saved && resultForActiveVehicle(destination, saved)) {
      renderResult(container, saved.kind, saved.result, saved.record);
    } else if (destination === 'assistant' && assistantContext && pendingForms.has(assistantForm)) {
      showEmpty(container, t('assistantReading'), t('assistantReadingHint'), 'message');
    } else showEmpty(container, t(title), t(hint()), iconName);
  }
  if (activePage === 'history') renderSelectedHistory();
  renderAssistantContext();
}

async function refreshResults(historyPromise = api('history')) {
  const requestedLanguage = language;
  try {
    const {items} = await historyPromise;
    if (requestedLanguage !== language) return;
    const records = new Map(items.map(record => [record.id, record]));
    for (const [destination, saved] of results) {
      const localRecord = records.get(saved.record?.id);
      if (localRecord) results.set(destination, {...saved, record: localRecord, result: {...saved.result, ...localRecord.result}});
    }
    if (historySelection) historySelection = records.get(historySelection.id) || historySelection;
    if (assistantContext) {
      const reply = records.get(results.get('assistant')?.record?.id)?.result?.diagnosis_context;
      const source = records.get(assistantContext.id);
      if (reply?.id === assistantContext.id) assistantContext = reply;
      else if (source) assistantContext = diagnosisContext(source);
    }
    renderCurrentResults();
  } catch { /* Keep the displayed result if the server is temporarily unreachable. */ }
}

document.querySelectorAll('.check-form[data-endpoint]').forEach(form => {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const endpoint = form.dataset.endpoint;
    const destination = form.dataset.result;
    const mode = activeMode;
    const requestLanguage = language;
    const submit = form.querySelector('button[type=submit]');
    const error = form.querySelector('.error');
    const previous = pendingForms.get(form);
    previous?.controller.abort();
    const pending = {original: previous?.original || [...submit.childNodes], controller: new AbortController()};
    pendingForms.set(form, pending);
    const linkedId = endpoint === 'assistant' ? assistantContext?.id : undefined;
    const activeProfile = garageVehicles.get(activeGarageId);
    if (endpoint === 'diagnose' && activeProfile && !matchesSymptomVehicle(activeProfile)) syncManualVehicle();
    const {vehicle, garageId: selectedGarage, scope: vehicleScope} = activeVehicle();
    const formData = new FormData(form);
    if (selectedGarage) formData.set('garage_id', selectedGarage);
    else for (const [name, value] of Object.entries(vehicle)) formData.set(name, value);
    let options = {method: 'POST', body: formData};
    if (form.enctype !== 'multipart/form-data') {
      const values = Object.fromEntries(formData);
      if (linkedId) values.diagnosis_id = linkedId;
      options = jsonPost(values);
    }
    options.signal = pending.controller.signal;
    submit.disabled = true;
    submit.dataset.processing = '';
    submit.textContent = t('processing');
    error.hidden = true;
    if (linkedId && !results.has('assistant')) {
      showEmpty(document.getElementById('result-assistant'), t('assistantReading'), t('assistantReadingHint'), 'message');
    }
    try {
      const data = await api(endpoint, options);
      if (pending.controller.signal.aborted) return;
      if (endpoint === 'assistant' && linkedId !== assistantContext?.id) return;
      const kind = data.record?.kind || (endpoint === 'diagnose' ? 'diagnosis' : endpoint);
      if (endpoint === 'assistant' && linkedId) {
        assistantContext = data.result?.diagnosis_context?.id === linkedId
          ? data.result.diagnosis_context : undefined;
        renderAssistantContext();
      }
      const saved = {kind, ...data, vehicleScope, linkedId: data.result?.diagnosis_context?.id};
      results.set(destination === 'diagnosis' ? mode : destination, saved);
      if ((destination !== 'diagnosis' || mode === activeMode) && resultForActiveVehicle(destination, saved)) {
        renderResult(document.getElementById('result-' + destination), kind, data.result, data.record);
      }
      if (requestLanguage !== language) void refreshResults();
    } catch (failure) {
      if (!pending.controller.signal.aborted &&
          (linkedId ? linkedId === assistantContext?.id : vehicleScope === activeVehicle().scope)) {
        error.textContent = requestLanguage === language ? failure.message : t('serverError');
        error.hidden = false;
      }
    } finally {
      if (pendingForms.get(form) === pending) {
        pendingForms.delete(form);
        submit.disabled = false;
        delete submit.dataset.processing;
        submit.replaceChildren(...pending.original);
        translateMarkup(submit);
        if (linkedId && !results.has('assistant')) renderCurrentResults();
      }
    }
  });
});

const fixedExamples = {
  dtc: {code: 'P0301'},
  fuel: {actual: '10.8', baseline: '8.7'}
};
let nextSymptomExample = 0;

document.querySelectorAll('[data-example]').forEach(button => {
  button.addEventListener('click', () => {
    const form = button.closest('[role=tabpanel]').querySelector('form');
    const mode = button.dataset.example;
    if (mode === 'symptoms') {
      const preset = formExamples.symptoms[nextSymptomExample];
      form.elements.namedItem('symptoms').value = preset[language].symptoms;
      nextSymptomExample = (nextSymptomExample + 1) % formExamples.symptoms.length;
      button.querySelector('[data-i18n]').dataset.i18n = 'next_example';
      translateMarkup(button);
      return;
    }
    for (const [name, value] of Object.entries(fixedExamples[mode])) {
      form.elements.namedItem(name).value = value;
    }
  });
});

const questionButtons = document.querySelectorAll('[data-question-index]');
questionButtons.forEach(button => {
  button.addEventListener('click', () => {
    const field = button.closest('form').elements.namedItem('issue');
    field.value = formExamples.questions[button.dataset.questionIndex][language].question;
    field.focus();
  });
});

document.querySelectorAll('input[type=file]').forEach(field => {
  field.addEventListener('change', () => {
    field.closest('label').querySelector('.file-name').textContent = field.files[0]?.name || '';
  });
});

const historyList = document.getElementById('history-list');
const historyColumns = document.getElementById('history-columns');
const historyResult = document.getElementById('result-history');
const historyResultCard = document.getElementById('history-result-card');
const historyOutcome = document.getElementById('history-outcome');
const historyNarrow = window.matchMedia('(max-width: 960px)');
let historyRenderedRecord;
let historyRenderedLanguage;

function historyEndpoint(before) {
  const query = new URLSearchParams();
  if (historyGarageId) query.set('garage_id', historyGarageId);
  if (before) query.set('before', before);
  return query.size ? 'history?' + query : 'history';
}

function positionHistoryResult() {
  const selected = historySelection && historyList.querySelector('[data-history-id="' + historySelection.id + '"]');
  const inline = historyNarrow.matches && selected;
  const parent = inline ? selected : historyColumns;
  if (historyResultCard.parentNode !== parent) parent.append(historyResultCard);
  historyResultCard.hidden = historyNarrow.matches && !selected;
}

historyNarrow.addEventListener('change', positionHistoryResult);

function historyPriority(record) {
  if (record.kind === 'dtc') return record.result.found ? 'medium' : 'unknown';
  if (record.kind !== 'diagnosis') return '';
  const matches = record.result.knowledge || [];
  if (matches.some(match => match.level === 'high')) return 'high';
  if (matches.some(match => match.level === 'medium') || record.result.dtc?.found) return 'medium';
  if (matches.length) return 'low';
  return 'unknown';
}

function renderHistoryRows(items, more, requestId) {
  const list = element('div', 'history-list');
  for (const record of items) {
    const row = element('article', 'history-entry');
    row.dataset.historyId = record.id;
    const button = element('button', 'history-item');
    button.type = 'button';
    button.setAttribute('aria-controls', historyResultCard.id);
    const overview = element('div', 'history-overview');
    const input = record.input || {};
    const label = input.symptoms || input.additional || input.dtc || input.code || input.issue ||
      input.filename || t(kinds[record.kind] || 'check');
    overview.append(element('strong', '', label));
    const level = historyPriority(record);
    if (level) {
      const chip = element('span', 'history-urgency', t({
        high: 'historyUrgent', medium: 'historyAttention', low: 'historyLow', unknown: 'historyUncertain'
      }[level]));
      chip.dataset.level = level;
      overview.append(chip);
    }
    const date = new Date(record.created_at);
    const metadata = [
      recordVehicleTitle(record) || t('historyNoVehicle'),
      Number.isFinite(date.getTime()) ? formats[language].date.format(date) : '',
    ].filter(Boolean);
    button.append(overview, element('span', 'history-meta', metadata.join(' · ')));
    button.addEventListener('click', () => {
      historySelection = historySelection?.id === record.id ? undefined : record;
      renderSelectedHistory();
    });
    row.append(button);
    list.append(row);
  }
  if (more) {
    const next = element('button', 'secondary history-more', t('historyEarlier'));
    const message = element('p', 'error');
    message.setAttribute('role', 'alert');
    message.hidden = true;
    next.type = 'button';
    next.addEventListener('click', async () => {
      next.disabled = true;
      message.hidden = true;
      try {
        const {items: previous, next_before} = await api(historyEndpoint(more));
        if (requestId !== pageRequest) return;
        renderHistoryRows([...items, ...previous], next_before, requestId);
        const id = previous[0]?.id;
        if (id) historyList.querySelector('[data-history-id="' + id + '"] .history-item')?.focus();
      } catch (failure) {
        if (requestId !== pageRequest) return;
        message.hidden = false;
        message.textContent = failure.message;
      } finally {
        next.disabled = false;
      }
    });
    list.append(next, message);
  }
  if (historyResultCard.parentNode !== historyColumns) historyColumns.append(historyResultCard);
  historyList.replaceChildren(list);
  renderSelectedHistory();
}

function renderSelectedHistory() {
  for (const row of historyList.querySelectorAll('.history-entry')) {
    const selected = row.dataset.historyId === String(historySelection?.id);
    const button = row.querySelector('.history-item');
    button.classList.toggle('is-current', selected);
    button.setAttribute('aria-expanded', String(selected));
  }
  positionHistoryResult();
  if (historyRenderedRecord === historySelection && historyRenderedLanguage === language) return;
  historyRenderedRecord = historySelection;
  historyRenderedLanguage = language;
  if (historySelection) renderResult(historyResult, historySelection.kind, historySelection.result, historySelection);
  else showEmpty(historyResult, t('historySelect'), t('historySelectHint'), 'report');
  renderHistoryOutcome(historySelection);
}

function renderHistoryOutcome(record, message = '') {
  historyOutcome.replaceChildren();
  if (!record || !['diagnosis', 'dtc'].includes(record.kind)) return;
  const section = element('section', 'history-outcome');
  const edit = element('button', 'secondary', t(record.outcome ? 'outcomeEdit' : 'outcomeAdd'));
  edit.type = 'button';
  section.append(element('h3', '', t('outcomeHeading')));
  if (record.outcome) {
    const {cause, work, cost, symptom_status} = record.outcome;
    const facts = element('dl', 'outcome-facts');
    const labels = {resolved: 'outcomeResolved', persists: 'outcomePersists'};
    for (const [label, value] of [
      ['outcomeCause', cause], ['outcomeWork', work], ['outcomeCost', Number.isFinite(cost) ? number(cost) : ''],
      ['outcomeSymptom', symptom_status ? t(labels[symptom_status]) : ''],
    ]) {
      if (value) facts.append(describe(t(label), value));
    }
    section.append(facts);
  } else section.append(element('p', 'hint', t('outcomeHint')));
  edit.addEventListener('click', () => {
    edit.replaceWith(historyOutcomeForm(record));
    section.querySelector('textarea').focus();
  });
  section.append(edit);
  if (message) {
    const saved = element('p', 'hint', message);
    saved.setAttribute('role', 'status');
    section.append(saved);
  }
  historyOutcome.append(section);
}

function historyOutcomeForm(record) {
  const form = element('form', 'form outcome-form');
  const outcome = record.outcome || {};
  for (const [name, key, maxLength] of [['cause', 'outcomeCause', 500], ['work', 'outcomeWork', 1000]]) {
    const field = element('label', '', t(key));
    const input = element('textarea');
    input.name = name;
    input.rows = 2;
    input.maxLength = maxLength;
    input.value = outcome[name] || '';
    field.append(input);
    form.append(field);
  }
  const numbers = element('div', 'field-grid');
  const moneyLabel = element('label', '', t('outcomeCost'));
  const money = element('input');
  Object.assign(money, {name: 'cost', type: 'number', min: '0', max: '100000000', step: '0.01', inputMode: 'decimal'});
  money.value = outcome.cost ?? '';
  moneyLabel.append(money);
  const symptomLabel = element('label', '', t('outcomeSymptom'));
  const symptom = element('select');
  symptom.name = 'symptom_status';
  symptom.append(new Option(t('outcomeUnknown'), ''), new Option(t('outcomeResolved'), 'resolved'),
    new Option(t('outcomePersists'), 'persists'));
  symptom.value = outcome.symptom_status || '';
  symptomLabel.append(symptom);
  numbers.append(moneyLabel, symptomLabel);
  const actions = element('div', 'garage-vehicle-actions');
  const save = element('button', 'primary', t('outcomeSave'));
  save.type = 'submit';
  const cancel = garageMenuButton(uiText[language].garage_cancel, () => {
    renderHistoryOutcome(record);
    historyOutcome.querySelector('button')?.focus();
  });
  const error = element('p', 'error');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  actions.append(save, cancel);
  form.append(numbers, actions, error);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    cancel.disabled = true;
    error.hidden = true;
    try {
      const {outcome: saved} = await api('history/' + record.id + '/outcome', jsonPost(Object.fromEntries(new FormData(form))));
      record.outcome = saved;
      if (historySelection?.id === record.id) {
        historySelection.outcome = saved;
        renderHistoryOutcome(historySelection, t('outcomeSaved'));
        historyOutcome.querySelector('button')?.focus();
      }
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      save.disabled = false;
      cancel.disabled = false;
    }
  });
  return form;
}

async function showHistory(requestId, historyPromise = api(historyEndpoint())) {
  const selected = historySelection?.id;
  if (historyResultCard.parentNode !== historyColumns) historyColumns.append(historyResultCard);
  showEmpty(historyList, t('historyLoading'), t('historyLoadingHint'), 'history');
  renderSelectedHistory();
  try {
    const {items, next_before} = await historyPromise;
    if (garageStatus === 'loading') await initialGarageLoad;
    if (requestId !== pageRequest) return;
    historySelection = items.find(item => item.id === selected);
    if (!items.length) {
      historySelection = undefined;
      showEmpty(historyList, t('historyEmpty'), t(historyGarageId ? 'garageHistoryEmptyHint' : 'historyEmptyHint'), 'history');
      renderSelectedHistory();
      return;
    }
    renderHistoryRows(items, next_before, requestId);
  } catch (failure) {
    if (requestId === pageRequest) showEmpty(historyList, t('historyUnavailable'), failure.message, 'info');
  }
}

function bars(rows, max = 1, formatValue = value => formats[language].metric.format(value)) {
  const wrapper = element('div', 'bars');
  for (const [label, value, highlight] of rows) {
    const row = element('div', highlight ? 'bar-row is-highlight' : 'bar-row');
    const track = element('span', 'bar-track');
    track.setAttribute('aria-hidden', 'true');
    const fill = element('span', 'bar-fill');
    fill.style.width = Math.max(0, Math.min(100, value / max * 100)) + '%';
    track.append(fill);
    row.append(element('span', 'bar-label', label), track, element('span', 'bar-value', formatValue(value)));
    wrapper.append(row);
  }
  return wrapper;
}

const edaSplitLabels = {train: 'edaTrain', validation: 'edaValidation', test: 'edaTest'};

function edaClassChart(report) {
  const panel = element('section', 'model-panel eda-panel');
  const header = element('div', 'eda-panel-header');
  const label = element('label', 'preference');
  const select = element('select', '');
  select.id = 'eda-split';
  const options = [['total', 'edaTotal'], ...report.splits.map(split => [split.id, edaSplitLabels[split.id]])];
  if (report.before_caps?.total > 0) options.push(['before_caps', 'edaBeforeCaps']);
  for (const [id, key] of options) {
    const option = element('option', '', t(key));
    option.value = id;
    select.append(option);
  }
  label.append(element('span', 'sr-only', t('edaSplit')), select);
  header.append(element('h3', '', t('edaClassDistribution')), label);
  const chart = element('div', 'eda-chart');
  chart.setAttribute('aria-live', 'polite');
  const beforeCapsHint = element('p', 'hint', t('edaBeforeCapsHint'));
  function renderDistribution() {
    const splitId = select.value;
    const beforeCaps = splitId === 'before_caps';
    const scope = beforeCaps ? report.before_caps : report;
    const countKey = beforeCaps ? 'total' : splitId;
    const total = countKey === 'total' ? scope.total : report.splits.find(split => split.id === splitId).count;
    const labels = new Map(report.classes.map(category => [category.id, category.label]));
    const distribution = scope.classes.map(category => [labels.get(category.id) || category.id, category[countKey]]);
    const maximum = Math.max(1, ...distribution.map(([, count]) => count));
    const rows = distribution.map(([label, count]) => [label, count, count === maximum]);
    chart.replaceChildren(bars(rows, maximum, count => `${number(count)} · ${percent(count / total)}`));
    beforeCapsHint.hidden = !beforeCaps;
  }
  select.addEventListener('change', renderDistribution);
  renderDistribution();
  panel.append(header, chart, beforeCapsHint);
  return panel;
}

function edaSplits(report) {
  const panel = element('section', 'model-panel eda-panel');
  const table = element('table', 'eda-table');
  table.append(element('caption', 'sr-only', t('edaSplits')));
  const head = table.createTHead().insertRow();
  for (const key of ['edaSplit', 'edaReports', 'edaShare']) {
    const cell = element('th', '', t(key));
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  for (const split of report.splits) {
    const header = element('th', '', t(edaSplitLabels[split.id]));
    header.scope = 'row';
    body.insertRow().append(header, element('td', '', number(split.count)), element('td', '', percent(split.count / report.total)));
  }
  panel.append(element('h3', '', t('edaSplits')), table, element('p', 'hint', t('edaSplitHint')));
  return panel;
}

function edaQuality(report) {
  const panel = element('section', 'model-panel eda-panel');
  const values = metrics([
    [t('edaDuplicates'), number(report.duplicate_descriptions)],
    [t('edaMissing'), number(report.rows_with_missing_fields)],
    [t('edaOverlap'), number(report.group_overlap)],
  ]);
  values.classList.add('eda-quality-values');
  panel.append(element('h3', '', t('edaQuality')), values);
  return panel;
}

function edaLengths(report) {
  const panel = element('section', 'model-panel eda-panel eda-chart');
  const maximum = Math.max(1, ...report.length_bins.map(bin => bin.count));
  const rows = report.length_bins.map(bin => [
    bin.max === null ? `${number(bin.min)}+` : `${number(bin.min)}–${number(bin.max)}`,
    bin.count,
    bin.count === maximum,
  ]);
  const {min, median, mean, max} = report.length_summary;
  panel.append(
    element('h3', '', t('edaLength')),
    bars(rows, maximum, number),
    element('p', 'hint', t('edaLengthSummary', [median, mean, min, max].map(value => number(value)))),
  );
  return panel;
}

async function showEda(requestId) {
  const container = document.getElementById('eda-content');
  const status = element('p', 'eda-status hint', t('edaLoading'));
  status.setAttribute('role', 'status');
  container.replaceChildren(status);
  try {
    const {result} = await api('model/eda');
    if (requestId !== pageRequest) return;
    if (result.status !== 'ready') {
      status.textContent = t('edaUnavailable');
      return;
    }
    const body = element('div', 'output');
    const summary = [[t('edaReports'), number(result.total)], [t('edaCategories'), number(result.classes.length)]];
    if (result.splits.every(split => Number.isFinite(split.vehicle_groups))) {
      const groups = result.splits.reduce((total, split) => total + split.vehicle_groups, 0);
      summary.push([t('edaVehicleGroups'), number(groups)]);
    }
    const grid = element('div', 'model-grid eda-grid');
    grid.append(edaClassChart(result), edaSplits(result));
    if (result.length_bins?.length && result.length_summary) grid.append(edaLengths(result));
    if (result.quality) grid.append(edaQuality(result.quality));
    body.append(metrics(summary), element('p', 'hint', t('edaDataset', result.data_period)), grid);
    const source = sourceLink(t('modelSource'), result.source_url);
    if (source) body.append(source);
    container.replaceChildren(body);
  } catch {
    if (requestId === pageRequest) status.textContent = t('edaUnavailable');
  }
}

function modelCharts(body, result) {
  const classes = (result.classes || []).map(item => typeof item === 'string' ? {id: item, label: item} : item);
  const extra = [];
  if (Number.isFinite(result.top3_accuracy)) extra.push([t('modelTop3'), percent(result.top3_accuracy)]);
  if (Number.isFinite(result.baseline_accuracy)) extra.push([t('modelBaseline'), percent(result.baseline_accuracy)]);
  if (extra.length) body.append(metrics(extra));
  const grid = element('div', 'model-grid');
  const compare = result.validation_macro_f1 || {};
  if (Object.keys(compare).length) {
    const panel = element('section', 'model-panel');
    const names = {logistic_regression: t('modelLogReg'), random_forest: t('modelForest')};
    const best = Math.max(...Object.values(compare));
    panel.append(element('h4', '', t('modelCompare')), bars(Object.entries(compare).map(([key, value]) => [names[key] || key, value, value === best])));
    grid.append(panel);
  }
  const perClass = result.test_per_class || {};
  if (classes.some(item => perClass[item.id])) {
    const panel = element('section', 'model-panel');
    const rows = classes.filter(item => perClass[item.id]).map(item => [item.label, perClass[item.id]['f1-score'], false]);
    rows.sort((a, b) => b[1] - a[1]);
    panel.append(element('h4', '', t('modelPerClass')), bars(rows));
    grid.append(panel);
  }
  const ruKk = result.ru_kk_eval;
  if (ruKk?.ru && ruKk?.kk) {
    const panel = element('section', 'model-panel');
    const rows = [[t('modelRuKkRu'), ruKk.ru.accuracy, false], [t('modelRuKkKk'), ruKk.kk.accuracy, false]];
    const total = ruKk.ru.total + ruKk.kk.total;
    const answered = ruKk.ru.answered + ruKk.kk.answered;
    panel.append(element('h4', '', t('modelRuKk')), bars(rows), element('p', 'hint', t('modelRuKkText', [number(total), number(answered), number(ruKk.ru.top1 + ruKk.kk.top1)])));
    grid.append(panel);
  }
  if (grid.children.length) body.append(grid);
  const matrix = result.confusion_matrix;
  if (matrix?.length && matrix.length === classes.length) {
    const panel = element('section', 'model-panel confusion');
    panel.append(element('h4', '', t('modelConfusion')), element('p', '', t('modelConfusionHint')));
    const scroller = element('div', 'confusion-scroll');
    const table = element('table', 'confusion-table');
    const head = table.createTHead().insertRow();
    head.append(element('th', '', ''));
    classes.forEach((item, index) => {
      const cell = element('th', '', String(index + 1));
      cell.title = item.label;
      cell.scope = 'col';
      head.append(cell);
    });
    const tbody = table.createTBody();
    matrix.forEach((row, rowIndex) => {
      const total = row.reduce((sum, value) => sum + value, 0) || 1;
      const tr = tbody.insertRow();
      const header = element('th', '', `${rowIndex + 1}. ${classes[rowIndex].label}`);
      header.scope = 'row';
      tr.append(header);
      row.forEach((value, columnIndex) => {
        const share = value / total;
        const cell = element('td', rowIndex === columnIndex ? 'is-diagonal' : '', number(value));
        cell.style.setProperty('--share', String(Math.round(Math.sqrt(share) * 100)));
        if (share > 0.45) cell.classList.add('is-dark');
        cell.title = `${classes[rowIndex].label} → ${classes[columnIndex].label}: ${number(value)}`;
        tr.append(cell);
      });
    });
    scroller.append(table);
    panel.append(scroller);
    body.append(panel);
  }
  const data = element('section', 'model-panel');
  data.append(element('h4', '', t('modelData')));
  const total = (result.train_size || 0) + (result.validation_size || 0) + (result.test_size || 0);
  if (total) data.append(element('p', '', t('modelDataText', [number(total), result.data_period || '—'])));
  data.append(element('h4', '', t('modelPipeline')));
  const steps = element('ol', 'model-steps');
  for (const key of ['modelStep1', 'modelStep2', 'modelStep3', 'modelStep4']) steps.append(element('li', '', t(key)));
  data.append(steps, element('h4', '', t('modelLimits')), element('p', '', t('modelLimitsText')));
  body.append(data);
}

async function showModel(requestId) {
  const root = document.getElementById('model-content');
  showEmpty(root, t('modelLoading'), t('modelLoadingHint'), 'layers');
  try {
    const {result} = await api('model');
    if (requestId !== pageRequest) return;
    const body = element('div', 'output');
    body.append(element('h3', '', result.name || t('modelTitle')));
    if (result.status === 'unavailable') {
      body.append(element('p', '', t('modelFileUnavailable')));
    } else {
      body.append(metrics([
        [t('accuracy'), percent(result.accuracy)], ['Macro-F1', Number.isFinite(result.macro_f1) ? formats[language].metric.format(result.macro_f1) : '—'],
        [t('testReports'), number(result.test_size)], [t('trainingReports'), number(result.train_size)]
      ]));
      body.append(element('p', '', t('modelDetails')), element('p', '', t('modelLanguage')));
      modelCharts(body, result);
      if (result.classes?.length && !result.confusion_matrix?.length) {
        body.append(element('h4', '', t('modelCategories')));
        body.append(list(result.classes.map(item => typeof item === 'string' ? item : item.label || item.id)));
      }
    }
    const source = sourceLink(result.source_name || t('modelSource'), result.source_url);
    if (source) body.append(source);
    root.replaceChildren(body);
  } catch (failure) {
    if (requestId === pageRequest) showEmpty(root, t('modelUnavailable'), failure.message, 'info');
  }
}

function openPage(scroll = true, historyPromise) {
  const hash = location.hash.slice(1);
  const requestId = ++pageRequest;
  activePage = Object.hasOwn(pages, hash) ? hash : 'diagnosis';
  document.querySelectorAll('.page').forEach(page => { page.hidden = page.id !== 'page-' + activePage; });
  document.querySelectorAll('.menu-link').forEach(link => {
    const selected = link.dataset.page === activePage;
    link.classList.toggle('is-active', selected);
    if (selected) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  document.getElementById('location-name').textContent = t(pages[activePage]);
  if (hash === 'prediction') selectMode('telemetry');
  else if (activePage === 'diagnosis') renderCurrentResults();
  else if (activePage === 'history') void showHistory(requestId, historyPromise);
  else if (activePage === 'garage' && garageStatus === 'error') void loadGarage();
  if (activePage === 'model') {
    void showEda(requestId);
    void showModel(requestId);
  }
  if (scroll) {
    if (hash === 'prediction' || hash === 'symptoms-text') {
      if (hash === 'symptoms-text') selectMode('symptoms');
      document.getElementById(hash === 'prediction' ? 'tab-telemetry' : 'symptoms-text')?.scrollIntoView({block: 'center'});
    } else window.scrollTo(0, 0);
  }
}

function openDiagnosticForm({reset = false} = {}) {
  if (location.hash !== '#diagnosis') history.pushState(null, '', '#diagnosis');
  if (activePage !== 'diagnosis') openPage(false);
  if (reset) {
    results.delete('symptoms');
    for (const name of ['symptoms', 'additional', 'dtc']) {
      const field = symptomsForm?.elements.namedItem(name);
      if (field) field.value = '';
    }
  }
  selectMode('symptoms');
  const input = document.getElementById('symptoms-text');
  input?.focus({preventScroll: true});
  input?.scrollIntoView({block: 'center'});
}

for (const id of ['new-check', 'describe-symptom']) {
  document.getElementById(id)?.addEventListener('click', event => {
    event.preventDefault();
    openDiagnosticForm({reset: id === 'new-check'});
  });
}

document.querySelector('.skip-link')?.addEventListener('click', event => {
  event.preventDefault();
  document.getElementById('main')?.focus();
});

const catalogMake = document.querySelector('#symptoms-form [name="make"]');
const garageMake = garageForm?.elements.namedItem('make');
const makes = document.getElementById('makes');
const models = document.getElementById('models');
const garageModels = document.getElementById('garage-model-options');
const vehicleCatalog = new Map();
let catalogStats = {};

function makeKey(make) {
  return make.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
}

function catalogOptions(values) {
  return values.map(value => {
    const option = document.createElement('option');
    option.value = value;
    return option;
  });
}

function populateModels() {
  for (const [field, datalist] of [[catalogMake, models], [garageMake, garageModels]]) {
    if (field && datalist) datalist.replaceChildren(...catalogOptions(vehicleCatalog.get(makeKey(field.value)) || []));
  }
}

function showCatalogStats() {
  for (const item of document.querySelectorAll('[data-catalog-stat]')) {
    const value = catalogStats[item.dataset.catalogStat];
    if (Number.isFinite(value)) item.textContent = number(value);
  }
}

async function loadCatalog() {
  try {
    const {vehicles, stats} = await api('catalog');
    if (!Array.isArray(vehicles)) return;
    catalogStats = stats || {};
    for (const vehicle of vehicles) {
      for (const name of [vehicle.make, ...(vehicle.aliases || [])]) {
        if (typeof name === 'string') vehicleCatalog.set(makeKey(name), vehicle.models);
      }
    }
    makes?.replaceChildren(...catalogOptions(vehicles.map(vehicle => vehicle.make)));
    populateModels();
    showCatalogStats();
  } catch { /* Vehicle fields remain usable as free text. */ }
}

function applyTheme() {
  root.dataset.theme = theme;
  if (themeSelect) themeSelect.value = theme;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = getComputedStyle(root).getPropertyValue('--page').trim();
}

function applyLanguage() {
  root.lang = language;
  if (languageSelect) languageSelect.value = language;
  translateMarkup();
  for (const button of questionButtons) {
    const preset = formExamples.questions[button.dataset.questionIndex][language];
    button.textContent = preset.label;
    button.title = preset.question;
  }
  showCatalogStats();
  renderGarage();
  for (const button of document.querySelectorAll('[data-processing]')) button.textContent = t('processing');
  window.dispatchEvent(new CustomEvent('acd:language', {detail: {language}}));
}

themeSelect?.addEventListener('change', () => {
  if (!supportedThemes.includes(themeSelect.value)) return;
  theme = themeSelect.value;
  savePreference(themeKey, theme);
  applyTheme();
  renderCurrentResults();
  window.dispatchEvent(new CustomEvent('acd:theme', {detail: {theme}}));
});

languageSelect?.addEventListener('change', () => {
  if (!supportedLanguages.includes(languageSelect.value)) return;
  language = languageSelect.value;
  savePreference(languageKey, language);
  const url = new URL(location.href);
  url.searchParams.set('lang', language);
  history.replaceState(history.state, '', url);
  applyLanguage();
  for (const error of document.querySelectorAll('.check-form .error, #garage-form .error')) error.hidden = true;
  renderCurrentResults();
  const historyPromise = activePage === 'history' || results.size || historySelection || assistantContext ? api('history') : undefined;
  openPage(false, historyGarageId ? undefined : historyPromise);
  if (historyPromise) void refreshResults(historyPromise);
});

catalogMake?.addEventListener('input', populateModels);
catalogMake?.addEventListener('change', populateModels);
garageMake?.addEventListener('input', populateModels);
garageMake?.addEventListener('change', populateModels);
garageHistoryFilter?.addEventListener('change', () => selectHistoryGarage(garageId(garageHistoryFilter.value)));
for (const name of vehicleFields) {
  const field = symptomsForm?.elements.namedItem(name);
  field?.addEventListener('input', () => syncManualVehicle());
  field?.addEventListener('change', () => syncManualVehicle());
}
function askAssistant(question, record, result) {
  assistantContext = record?.id && result ? diagnosisContext(record, result) : undefined;
  results.delete('assistant');
  renderAssistantContext();
  if (location.hash !== '#assistant') {
    location.hash = 'assistant';
    openPage(false);
  }
  const issue = assistantForm.elements.namedItem('issue');
  issue.value = question;
  assistantForm.requestSubmit();
}

window.ACD = Object.assign(window.ACD || {}, {
  language: () => language, t, icon, element, selectMode, renderCurrentResults, showEmpty, number, percent,
  openDiagnosticForm,
  askAssistant, setShowroomVehicle, activeMode: () => activeMode, vehicle: activeVehicle,
  garage: () => ({vehicles: [...garageVehicles.values()], activeId: activeGarageId, status: garageStatus})
});
applyTheme();
applyLanguage();
selectMode(activeMode);
window.addEventListener('hashchange', () => openPage());
initialGarageLoad = loadGarage();
openPage();
void loadCatalog();
