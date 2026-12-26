package kr.roomgrid.app;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 앱 안에 직접 만든 플러그인은 화면(Bridge)이 만들어지기 전에 등록해야 함
        registerPlugin(GallerySaverPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
