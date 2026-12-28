obs = obslua

local function get_script_dir()
  local dir = script_path()
  if not dir or dir == "" then
    local src = debug.getinfo(2, "S").source or ""
    if src:sub(1, 1) == "@" then
      src = src:sub(2)
    end
    dir = src:match("(.*[/\\])") or ""
  end
  return dir:gsub("/", "\\")
end

function script_description()
  return "Arranca automaticamente OBS Valorant Alerts al abrir OBS Studio y lo cierra al salir."
end

function script_load(settings)
  local vbs_path = get_script_dir() .. "start-hidden.vbs"
  os.execute('start "" wscript.exe "' .. vbs_path .. '"')
end

function script_unload()
  local stop_vbs = get_script_dir() .. "stop-hidden.vbs"
  os.execute('start "" wscript.exe "' .. stop_vbs .. '"')
end
