--[[ Çift listesi ve çiftin yayın klasörleri (panel ile "Çiftleri getir" ortak kullanır). ]]
local LrApplication = import 'LrApplication'
local Api = require 'Api'

local Couples = {}

-- Seçimini tamamlamış ve düzenlenmişi henüz yüklenmemiş çiftler en üstte; diğerleri sitedeki sırayla
function Couples.sorted(list)
  local top, rest = {}, {}
  for _, c in ipairs(list) do
    if c.sel == 'done' and c.duzenli == 0 then top[#top + 1] = c else rest[#rest + 1] = c end
  end
  for _, c in ipairs(rest) do top[#top + 1] = c end
  return top
end

local function lower(s)
  return string.lower((tostring(s):gsub('İ', 'i'):gsub('I', 'ı'):gsub('Ş', 'ş'):gsub('Ç', 'ç'):gsub('Ğ', 'ğ'):gsub('Ü', 'ü'):gsub('Ö', 'ö')))
end

function Couples.items(list, search)
  local items, q = {}, lower(search or '')
  for _, c in ipairs(list) do
    if q == '' or string.find(lower(c.name), q, 1, true) then
      local mark = (c.sel == 'done' and c.duzenli == 0) and '  ·  düzenleme bekliyor' or ''
      local date = c.date ~= '' and ('  ·  ' .. c.date) or ''
      items[#items + 1] = { title = c.name .. date .. mark, value = c.id }
    end
  end
  return items
end

-- Çiftin kümesini ve iki klasörünü yoksa oluşturur. withWriteAccessDo içinde çağrılır.
function Couples.ensure(service, c, name)
  local key = 'cift:' .. c.id
  local set, created
  for _, s in ipairs(service:getChildCollectionSets()) do
    if s:getRemoteId() == key then set = s end
  end
  if not set then
    set = service:createPublishedCollectionSet(name, nil, true)
    set:setRemoteId(key)
    set:setRemoteUrl(Api.site() .. '/admin/ciftler/' .. c.id)
    created = true
  end
  local have = {}
  for _, col in ipairs(set:getChildCollections()) do
    local r = col:getRemoteId()
    if r then have[r] = col end
  end
  for _, def in ipairs({ { 'secim', 'Seçim için' }, { 'duzenli', 'Düzenlenmiş' } }) do
    local rid = c.id .. ':' .. def[1]
    if not have[rid] then
      local col = service:createPublishedCollection(def[2], set, true)
      col:setRemoteId(rid)
      col:setRemoteUrl(Api.site() .. '/admin/ciftler/' .. c.id)
      have[rid] = col
    end
  end
  return have[c.id .. ':duzenli'], created
end

-- Aynı adlı iki çift karışmasın: ad tekrar ediyorsa tarihi eklenir
function Couples.displayName(c, list)
  local n = 0
  for _, o in ipairs(list) do if o.name == c.name then n = n + 1 end end
  if n > 1 and c.date ~= '' then return c.name .. ' · ' .. c.date end
  return c.name
end

function Couples.service()
  local services = LrApplication.activeCatalog():getPublishServices(_PLUGIN.id)
  return services and services[1]
end

Couples.NO_SERVICE = 'Önce yayın hizmetini kurun: Kitaplık’ta sol paneldeki "Yayın Hizmetleri" › + › "Yayın Hizmetine Git…" › HM4 Studio. Bağlantı kodunu orada girip Kaydet’e basın.'

-- Çiftin "Düzenlenmiş" klasörü. Dönüş: klasör ya da nil, açıklama
function Couples.editedCollection(c, list)
  local service = Couples.service()
  if not service then return nil, Couples.NO_SERVICE end
  local found
  LrApplication.activeCatalog():withWriteAccessDo('HM4: çift klasörü', function()
    Couples.ensure(service, c, Couples.displayName(c, list))
  end, { timeout = 60 })
  -- yeni oluşturulan klasör ancak yazma bittikten sonra okunabilir
  for _, s in ipairs(service:getChildCollectionSets()) do
    if s:getRemoteId() == 'cift:' .. c.id then
      for _, col in ipairs(s:getChildCollections()) do
        if col:getRemoteId() == c.id .. ':duzenli' then found = col end
      end
    end
  end
  if not found then return nil, 'Çiftin klasörü oluşturulamadı. "HM4: Çiftleri getir" deyip tekrar deneyin.' end
  return found
end

return Couples
