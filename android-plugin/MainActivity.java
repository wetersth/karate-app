package kz.dojo.kaisar;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApplicationStoragePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
