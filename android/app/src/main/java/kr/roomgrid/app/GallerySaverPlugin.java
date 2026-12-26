package kr.roomgrid.app;

import android.Manifest;
import android.annotation.TargetApi;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Locale;

/**
 * 그림을 공유 창 없이 갤러리(Pictures/RoomGrid)에 PNG 로 저장.
 * Android 10 이상은 자기 파일을 쓰는 데 권한이 필요 없고, 9 이하만 저장 권한을 물어봄
 */
@CapacitorPlugin(
    name = "GallerySaver",
    permissions = @Permission(alias = GallerySaverPlugin.STORAGE, strings = { Manifest.permission.WRITE_EXTERNAL_STORAGE })
)
public class GallerySaverPlugin extends Plugin {

    static final String STORAGE = "storage";
    private static final String ALBUM = "RoomGrid";
    private static final String MIME = "image/png";
    private static final byte[] PNG_SIGNATURE = { (byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n' };

    /** { base64Data, fileName } → { uri } */
    @PluginMethod
    public void save(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState(STORAGE) != PermissionState.GRANTED) {
            requestPermissionForAlias(STORAGE, call, "storageAnswered");
            return;
        }
        // 플러그인 전용 스레드에서 실행 (화면이 멈추지 않게)
        execute(() -> write(call));
    }

    @PermissionCallback
    private void storageAnswered(PluginCall call) {
        if (getPermissionState(STORAGE) != PermissionState.GRANTED) {
            call.reject("저장 권한이 없습니다", "PERMISSION_DENIED");
            return;
        }
        execute(() -> write(call));
    }

    private void write(PluginCall call) {
        try {
            byte[] png = decode(call.getString("base64Data"));
            String name = safeName(call.getString("fileName"));
            Uri uri = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? toMediaStore(png, name) : toPictures(png, name);
            JSObject result = new JSObject();
            result.put("uri", uri.toString());
            call.resolve(result);
        } catch (IllegalArgumentException e) {
            call.reject(e.getMessage(), "INVALID_INPUT", e);
        } catch (Exception | OutOfMemoryError e) {
            call.reject("갤러리에 저장하지 못했습니다: " + e.getMessage(), "SAVE_FAILED");
        }
    }

    /** 접두사(data:image/png;base64,)를 떼고 풂. 비었거나 PNG 가 아니면 거절 */
    private static byte[] decode(String data) {
        if (data == null) throw new IllegalArgumentException("이미지가 비어 있습니다");
        int start = data.startsWith("data:") ? data.indexOf(',') + 1 : 0;
        byte[] png = Base64.decode(data.substring(start), Base64.DEFAULT);
        if (png.length <= PNG_SIGNATURE.length) throw new IllegalArgumentException("이미지가 비어 있습니다");
        for (int i = 0; i < PNG_SIGNATURE.length; i++) {
            if (png[i] != PNG_SIGNATURE[i]) throw new IllegalArgumentException("PNG 이미지가 아닙니다");
        }
        return png;
    }

    /** 폴더를 벗어나는 글자를 빼고 .png 로 끝나게 함 */
    private static String safeName(String fileName) {
        String name = fileName == null ? "" : fileName.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "").replaceAll("^\\.+", "").trim();
        if (name.toLowerCase(Locale.ROOT).endsWith(".png")) name = name.substring(0, name.length() - 4);
        if (name.isEmpty()) throw new IllegalArgumentException("파일 이름이 비어 있습니다");
        return name + ".png";
    }

    @TargetApi(Build.VERSION_CODES.Q)
    private Uri toMediaStore(byte[] png, String name) throws IOException {
        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        values.put(MediaStore.Images.Media.MIME_TYPE, MIME);
        values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/" + ALBUM);
        values.put(MediaStore.Images.Media.IS_PENDING, 1);
        Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
        if (uri == null) throw new IOException("갤러리 항목을 만들 수 없습니다");
        try {
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("파일을 열 수 없습니다");
                out.write(png);
            }
            // 다 쓴 뒤에 공개해야 갤러리에 바로 나타남
            ContentValues done = new ContentValues();
            done.put(MediaStore.Images.Media.IS_PENDING, 0);
            if (resolver.update(uri, done, null, null) < 1) throw new IOException("갤러리에 반영할 수 없습니다");
            return uri;
        } catch (IOException | RuntimeException e) {
            // 쓰다 만 항목이 남지 않게
            resolver.delete(uri, null, null);
            throw e;
        }
    }

    /** Android 9 이하 */
    @SuppressWarnings("deprecation")
    private Uri toPictures(byte[] png, String name) throws IOException {
        Context context = getContext();
        File album = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), ALBUM);
        if (!album.isDirectory() && !album.mkdirs()) throw new IOException("폴더를 만들 수 없습니다");
        File file = new File(album, name);
        String stem = name.substring(0, name.length() - 4);
        for (int i = 1; file.exists(); i++) file = new File(album, stem + " (" + i + ").png");
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(png);
        } catch (IOException e) {
            file.delete();
            throw e;
        }
        MediaScannerConnection.scanFile(context, new String[] { file.getAbsolutePath() }, new String[] { MIME }, null);
        return Uri.fromFile(file);
    }
}
