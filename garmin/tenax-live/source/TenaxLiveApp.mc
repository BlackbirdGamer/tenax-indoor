// TENAX Live · campo de datos de Connect IQ.
// Durante la actividad manda cada pocos segundos la posición, la altitud, la distancia, el tiempo, el pulso,
// la potencia y la cadencia al enlace del canal (el mismo que da TENAX en Configuración › Directos).
// El reloj o Edge lo envía a través de la app Garmin Connect del móvil (Bluetooth), sin abrir nada más.
import Toybox.Application;
import Toybox.Lang;
import Toybox.WatchUi;

class TenaxLiveApp extends Application.AppBase {
    function initialize() { AppBase.initialize(); }
    function getInitialView() as [WatchUi.Views] or [WatchUi.Views, WatchUi.InputDelegates] {
        return [new TenaxLiveField()];
    }
    // Al cambiar el enlace en Garmin Connect, el campo lo vuelve a leer
    function onSettingsChanged() as Void { WatchUi.requestUpdate(); }
}
