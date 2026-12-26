--[[ Kitaplık / Dosya › Eklenti Ekstraları › HM4: Düzenleme paneli
  Lightroom'un üstünde açık duran küçük pencere. Her düğme, "Düğmeleri ayarla"da seçilen
  develop preset'ini seçili karelerin hepsine uygular (yapay zekâ maskeli preset'ler yeniden hesaplanır).
  Alt kısım: düzenlenen kareleri çiftin "Düzenlenmiş" galerisine gönderir. ]]
local LrApplication = import 'LrApplication'
local LrDialogs = import 'LrDialogs'
local LrTasks = import 'LrTasks'
local LrFunctionContext = import 'LrFunctionContext'
local LrBinding = import 'LrBinding'
local LrView = import 'LrView'
local LrPrefs = import 'LrPrefs'
local LrProgressScope = import 'LrProgressScope'
local LrUndo = import 'LrUndo'

local Api = require 'Api'
local Couples = require 'Couples'

local BUTTONS = {
  { key = 'gelinlik', title = 'Gelinlik beyazlat' },
  { key = 'dis', title = 'Diş beyazlat' },
  { key = 'damatlik', title = 'Damatlık' },
  { key = 'cilt', title = 'Cilt yumuşat' },
  { key = 'arkaplan', title = 'Arka planı karart' },
  { key = 'alt', title = 'Alttan karart' },
  { key = 'isik', title = 'Oto ışık' },
  { key = 'duzelt', title = 'Oto düzelt' },
}

local prefs = LrPrefs.prefsForPlugin()

-- Kullanıcının bütün develop preset'leri: { uuid, name, title }
local function allPresets()
  local out = {}
  for _, folder in ipairs(LrApplication.developPresetFolders()) do
    local ok, fname, list = pcall(function() return folder:getName(), folder:getDevelopPresets() end)
    if ok then
      for _, p in ipairs(list) do
        out[#out + 1] = { uuid = p:getUuid(), name = p:getName(), title = fname .. ' › ' .. p:getName() }
      end
    end
  end
  return out
end

-- Seçilmemiş düğme için "HM4 <düğme adı>" adlı preset varsa kendiliğinden bağlanır
local function autoMap()
  local presets
  for _, b in ipairs(BUTTONS) do
    if prefs['preset_' .. b.key] == nil then
      presets = presets or allPresets()
      for _, p in ipairs(presets) do
        if p.name == 'HM4 ' .. b.title then prefs['preset_' .. b.key] = p.uuid end
      end
    end
  end
end

local function presetFor(key)
  local uuid = prefs['preset_' .. key]
  if not uuid or uuid == '' then return nil end
  return LrApplication.developPresetByUuid(uuid)
end

-- Seçili kareler. Hiçbir şey seçili değilken getTargetPhotos bütün şeridi döndürür; o durumda boş dönülür.
local function selected()
  local catalog = LrApplication.activeCatalog()
  if not catalog:getTargetPhoto() then return {} end
  return catalog:getTargetPhotos()
end

local lastSteps = 0

local function applyPresets(list, amount)
  local photos = selected()
  if #photos == 0 then LrDialogs.message('HM4 Studio', 'Önce en az bir kare seçin.', 'info'); return end
  if #photos > 100 and LrDialogs.confirm(#photos .. ' kareye uygulanacak', 'Devam edilsin mi?', 'Uygula') ~= 'ok' then return end
  local catalog = LrApplication.activeCatalog()
  local steps, aiFailed = 0, 0
  LrFunctionContext.callWithContext('hm4_apply', function(context)
    LrDialogs.attachErrorDialogToFunctionContext(context)
    local progress = LrProgressScope { title = 'HM4: ' .. #photos .. ' kare düzenleniyor', functionContext = context }
    catalog:withWriteAccessDo('HM4: preset', function()
      for _, preset in ipairs(list) do
        for _, photo in ipairs(photos) do photo:applyDevelopPreset(preset, nil, amount) end
      end
    end, { timeout = 60 })
    steps = 1
    -- Yapay zekâ maskeleri her karede ayrıca hesaplanır (Lightroom 13.3+); küçük gruplarla, iptal edilebilir
    for first = 1, #photos, 5 do
      if progress:isCanceled() then break end
      progress:setPortionComplete((first - 1) / #photos)
      progress:setCaption('Maskeler hesaplanıyor: ' .. first .. ' / ' .. #photos)
      catalog:withWriteAccessDo('HM4: maskeleri güncelle', function()
        for i = first, math.min(first + 4, #photos) do
          local ok = pcall(function() photos[i]:updateAISettings() end)
          if not ok then aiFailed = aiFailed + 1 end
        end
      end, { timeout = 120 })
      steps = steps + 1
    end
    progress:done()
  end)
  lastSteps = steps
  if aiFailed > 0 then
    LrDialogs.message('HM4 Studio', aiFailed .. ' karede maske güncellenemedi. O kareleri seçip Fotoğraf › Develop Ayarları › Yapay Zekâ Ayarlarını Güncelle deyin.', 'warning')
  else
    LrDialogs.showBezel(#photos .. ' kare tamam')
  end
end

local function undoLast()
  if lastSteps == 0 then LrDialogs.showBezel('Geri alınacak işlem yok'); return end
  for _ = 1, lastSteps do
    if LrUndo.canUndo() then LrUndo.undo(); LrTasks.sleep(0.2) end
  end
  lastSteps = 0
end

local function setup()
  LrFunctionContext.callWithContext('hm4_setup', function(context)
    local f = LrView.osFactory()
    local props = LrBinding.makePropertyTable(context)
    local items = { { title = '— seçilmedi —', value = '' } }
    for _, p in ipairs(allPresets()) do items[#items + 1] = { title = p.title, value = p.uuid } end
    local rows = { bind_to_object = props, spacing = f:control_spacing(),
      f:static_text { title = 'Her düğmeye bir develop preset’i bağlayın. Adı "HM4 Diş beyazlat" gibi olanlar kendiliğinden bağlanır.' },
    }
    for _, b in ipairs(BUTTONS) do
      props[b.key] = prefs['preset_' .. b.key] or ''
      props['r_' .. b.key] = prefs['routine_' .. b.key] == true
      rows[#rows + 1] = f:row {
        f:static_text { title = b.title, width = LrView.share 'hm4_name' },
        f:popup_menu { value = LrView.bind(b.key), items = items, width_in_chars = 30 },
        f:checkbox { title = 'Rutinimde', value = LrView.bind('r_' .. b.key) },
      }
    end
    if LrDialogs.presentModalDialog { title = 'HM4 Studio — Düğmeleri ayarla', actionVerb = 'Kaydet', contents = f:column(rows) } == 'ok' then
      for _, b in ipairs(BUTTONS) do
        prefs['preset_' .. b.key] = props[b.key]
        prefs['routine_' .. b.key] = props['r_' .. b.key]
      end
    end
  end)
end

-- Seçili karenin ait olduğu çift: "<Çift> – Albüm" koleksiyonundan (aynı adlı iki çift varsa tahmin yapılmaz)
local function guessCouple(couples)
  local photo = LrApplication.activeCatalog():getTargetPhoto()
  if not photo then return nil end
  local names = {}
  for _, col in ipairs(photo:getContainedCollections()) do names[col:getName()] = true end
  local hit, n = nil, 0
  for _, c in ipairs(couples) do
    if names[c.name .. ' – Albüm'] then hit, n = c, n + 1 end
  end
  if n == 1 then return hit end
  return nil
end

local function send(props, couples)
  local couple
  for _, c in ipairs(couples) do if c.id == props.couple then couple = c end end
  if not couple then LrDialogs.message('HM4 Studio', 'Önce çifti seçin.', 'info'); return end
  local photos = selected()
  if #photos == 0 then LrDialogs.message('HM4 Studio', 'Gönderilecek kareleri seçin.', 'info'); return end
  if LrDialogs.confirm(couple.name, #photos .. ' kare bu çiftin düzenlenmiş galerisine gönderilsin mi?', 'Gönder') ~= 'ok' then return end
  local col, why = Couples.editedCollection(couple, couples)
  if not col then LrDialogs.message('HM4 Studio', why, 'info'); return end
  LrApplication.activeCatalog():withWriteAccessDo('HM4: düzenlenmişlere ekle', function()
    col:addPhotos(photos)
  end, { timeout = 60 })
  col:publishNow()
end

LrTasks.startAsyncTask(function()
  LrFunctionContext.callWithContext('hm4_panel', function(context)
    LrDialogs.attachErrorDialogToFunctionContext(context)
    autoMap()
    local f = LrView.osFactory()
    local props = LrBinding.makePropertyTable(context)
    local couples = Couples.sorted(Api.couples() or {})
    local busy = false

    local function refresh()
      props.count = #selected() .. ' kare seçili'
      local c = guessCouple(couples)
      if c and props.search == '' then props.couple = c.id end
    end
    props.search = ''
    props.amount = 100
    props.items = Couples.items(couples, '')
    props.couple = props.items[1] and props.items[1].value or nil
    refresh()
    props:addObserver('search', function()
      props.items = Couples.items(couples, props.search)
      props.couple = props.items[1] and props.items[1].value or nil
    end)

    local function run(fn)
      return function()
        if busy then return end
        busy = true
        LrTasks.startAsyncTask(function()
          local ok, err = LrTasks.pcall(fn)
          busy = false
          if not ok then LrDialogs.message('HM4 Studio', tostring(err), 'warning') end
        end)
      end
    end
    local function button(b)
      return f:push_button { title = b.title, width = 150, action = run(function()
        local preset = presetFor(b.key)
        if not preset then LrDialogs.message('HM4 Studio', '"' .. b.title .. '" için preset seçilmemiş. "Düğmeleri ayarla"ya basın.', 'info'); return end
        applyPresets({ preset }, props.amount)
      end) }
    end

    local rows = { bind_to_object = props, spacing = f:control_spacing(),
      f:picture { value = _PLUGIN:resourceId('header.png') },
      f:static_text { title = LrView.bind 'count', width = 300 },
    }
    for i = 1, #BUTTONS, 2 do rows[#rows + 1] = f:row { button(BUTTONS[i]), button(BUTTONS[i + 1]) } end
    rows[#rows + 1] = f:row {
      f:static_text { title = 'Güç' },
      f:radio_button { title = 'Az', value = LrView.bind 'amount', checked_value = 60 },
      f:radio_button { title = 'Normal', value = LrView.bind 'amount', checked_value = 100 },
      f:radio_button { title = 'Çok', value = LrView.bind 'amount', checked_value = 140 },
    }
    rows[#rows + 1] = f:push_button { title = 'Rutinimi uygula', width = 310, action = run(function()
      local list = {}
      for _, b in ipairs(BUTTONS) do
        if prefs['routine_' .. b.key] then
          local p = presetFor(b.key)
          if p then list[#list + 1] = p end
        end
      end
      if #list == 0 then LrDialogs.message('HM4 Studio', 'Rutininiz boş. "Düğmeleri ayarla"da "Rutinimde" kutularını işaretleyin.', 'info'); return end
      applyPresets(list, props.amount)
    end) }
    rows[#rows + 1] = f:row {
      f:push_button { title = 'Geri al', width = 150, action = run(undoLast) },
      f:push_button { title = 'Düğmeleri ayarla', width = 150, action = run(setup) },
    }
    rows[#rows + 1] = f:separator { width = 310 }
    rows[#rows + 1] = f:row { f:static_text { title = 'Çift ara' }, f:edit_field { value = LrView.bind 'search', immediate = true, width_in_chars = 26 } }
    rows[#rows + 1] = f:popup_menu { value = LrView.bind 'couple', items = LrView.bind 'items', width = 310 }
    rows[#rows + 1] = f:push_button { title = 'Düzenlenmişlere gönder', width = 310, action = run(function() send(props, couples) end) }

    LrDialogs.presentFloatingDialog(_PLUGIN, {
      title = 'HM4 Düzenleme',
      contents = f:column(rows),
      save_frame = 'hm4Panel',
      blockTask = true,
      selectionChangeObserver = function() LrTasks.startAsyncTask(refresh) end,
    })
  end)
end)
