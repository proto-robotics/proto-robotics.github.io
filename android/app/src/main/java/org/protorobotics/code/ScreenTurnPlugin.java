package org.protorobotics.code;

import android.content.pm.ActivityInfo;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Which ways the screen may turn. The app is landscape (the manifest says
 * so); the Python editor with the simplified menu on may also turn to
 * portrait. The web side is src/helpers/screenTurnHelper.js.
 */
@CapacitorPlugin(name = "ScreenTurn")
public class ScreenTurnPlugin extends Plugin {
    /** Takes `portrait`: true lets the screen turn any way, false keeps it landscape. */
    @PluginMethod
    public void set(PluginCall call) {
        boolean portrait = Boolean.TRUE.equals(call.getBoolean("portrait", false));
        getActivity().runOnUiThread(() -> getActivity().setRequestedOrientation(
            portrait ? ActivityInfo.SCREEN_ORIENTATION_FULL_USER : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE));
        call.resolve();
    }
}
