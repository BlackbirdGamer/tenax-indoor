// TENAX · campo de datos de Connect IQ (gratis).
// En el reloj o Edge enseña, con el estilo de TENAX: potencia por zonas, la vuelta o el bloque del entreno,
// lo que queda de ruta, y, con TENAX Live, tu carrera (puesto, rivales, próxima subida, perfil) y los ánimos
// de quien te sigue. Habla con TENAX Live a través de la app Garmin Connect del móvil:
//  - relojes y Edge con Connect IQ 5 o superior: cada 15 s, desde el propio campo;
//  - los anteriores (Fenix 6, Forerunner 945, Edge 530/830/1030…): cada 5 minutos, en segundo plano,
//    que es lo que Garmin permite a un campo de datos en esos equipos.
import Toybox.Application;
import Toybox.Background;
import Toybox.Lang;
import Toybox.System;
import Toybox.Time;
import Toybox.WatchUi;

(:background)
class TenaxApp extends Application.AppBase {
    function initialize() { AppBase.initialize(); }

    function getInitialView() as [WatchUi.Views] or [WatchUi.Views, WatchUi.InputDelegates] {
        startBackground();
        return [new TenaxField()];
    }

    // Connect IQ 5 o más: el campo puede hablar con el móvil él mismo, cada 15 s
    static function fastLink() as Boolean {
        var v = System.getDeviceSettings().monkeyVersion;
        return v != null && v[0] >= 5;
    }

    // Equipos anteriores: segundo plano cada 5 minutos (lo mínimo que deja Garmin)
    function startBackground() as Void {
        if (!(Toybox has :Background)) { return; }
        if (fastLink()) { Background.deleteTemporalEvent(); return; }
        Background.registerForTemporalEvent(new Time.Duration(300));
    }

    function getServiceDelegate() as [System.ServiceDelegate] {
        return [new TenaxBackground()];
    }

    // Lo que trae el segundo plano (la respuesta de TENAX Live) queda guardado para el campo
    function onBackgroundData(data as Application.PersistableType) as Void {
        if (data instanceof Dictionary) {
            Application.Storage.setValue("live", data as Dictionary<Application.PropertyKeyType, Application.PropertyValueType>);
        }
        WatchUi.requestUpdate();
    }

    function onSettingsChanged() as Void { WatchUi.requestUpdate(); }
}
