package kz.dojo.kaisar;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;
import java.util.List;

@CapacitorPlugin(name = "ApplicationStorage")
public class ApplicationStoragePlugin extends Plugin {
    private static final String PREFS = "dojo_kaisar_application_storage";
    private static final String KIND_TOURNAMENT = "tournament";
    private static final String KIND_EXAM = "exam";

    private String normalizeKind(String value) {
        return KIND_EXAM.equals(value) ? KIND_EXAM : KIND_TOURNAMENT;
    }

    private String preferenceKey(String kind) {
        return "folder_" + normalizeKind(kind);
    }

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        getActivity().runOnUiThread(() -> startActivityForResult(call, intent, "folderPicked"));
    }

    @ActivityCallback
    private void folderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null
                || result.getData().getData() == null) {
            call.reject("Выбор папки отменён.");
            return;
        }
        Uri uri = result.getData().getData();
        int flags = result.getData().getFlags()
                & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri, flags);
            String kind = normalizeKind(call.getString("kind"));
            preferences().edit().putString(preferenceKey(kind), uri.toString()).apply();
            JSObject response = new JSObject();
            response.put("selected", true);
            response.put("uri", uri.toString());
            response.put("name", displayName(uri));
            response.put("kind", kind);
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Android не разрешил сохранить доступ к этой папке. Выбери другую папку.", error);
        }
    }

    @PluginMethod
    public void getFolder(PluginCall call) {
        String kind = normalizeKind(call.getString("kind"));
        String value = preferences().getString(preferenceKey(kind), null);
        JSObject response = new JSObject();
        if (value == null) {
            response.put("selected", false);
            response.put("kind", kind);
            call.resolve(response);
            return;
        }
        Uri uri = Uri.parse(value);
        boolean granted = false;
        List<android.content.UriPermission> permissions = getContext().getContentResolver().getPersistedUriPermissions();
        for (android.content.UriPermission permission : permissions) {
            if (uri.equals(permission.getUri()) && permission.isWritePermission()) {
                granted = true;
                break;
            }
        }
        if (!granted) {
            preferences().edit().remove(preferenceKey(kind)).apply();
            response.put("selected", false);
            response.put("kind", kind);
        } else {
            response.put("selected", true);
            response.put("uri", value);
            response.put("name", displayName(uri));
            response.put("kind", kind);
        }
        call.resolve(response);
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String kind = normalizeKind(call.getString("kind"));
        String folder = preferences().getString(preferenceKey(kind), null);
        if (folder == null) {
            call.reject("Сначала выбери папку для хранения заявок.");
            return;
        }
        String fileName = call.getString("fileName");
        String mimeType = call.getString("mimeType");
        String data = call.getString("data");
        if (fileName == null || fileName.trim().isEmpty() || mimeType == null || data == null) {
            call.reject("Не переданы имя, тип или содержимое файла.");
            return;
        }
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            Uri treeUri = Uri.parse(folder);
            String documentId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, documentId);
            Uri fileUri = DocumentsContract.createDocument(getContext().getContentResolver(), parentUri, mimeType, fileName);
            if (fileUri == null) throw new IllegalStateException("Хранилище не создало файл.");
            try (OutputStream output = getContext().getContentResolver().openOutputStream(fileUri, "w")) {
                if (output == null) throw new IllegalStateException("Не удалось открыть файл для записи.");
                output.write(bytes);
                output.flush();
            }
            JSObject response = new JSObject();
            response.put("uri", fileUri.toString());
            response.put("fileName", fileName);
            response.put("folderName", displayName(treeUri));
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Не удалось сохранить файл в выбранную папку. Возможно, хранилище не поддерживает запись.", error);
        }
    }

    @PluginMethod
    public void saveBackup(PluginCall call) {
        String fileName = call.getString("fileName");
        String data = call.getString("data");
        if (fileName == null || fileName.trim().isEmpty() || data == null) {
            call.reject("Не переданы имя или содержимое резервной копии.");
            return;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        getActivity().runOnUiThread(() -> startActivityForResult(call, intent, "backupDocumentCreated"));
    }

    @ActivityCallback
    private void backupDocumentCreated(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null
                || result.getData().getData() == null) {
            call.reject("Сохранение резервной копии отменено.");
            return;
        }

        Uri uri = result.getData().getData();
        String fileName = call.getString("fileName");
        String data = call.getString("data");
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            try (OutputStream output = getContext().getContentResolver().openOutputStream(uri, "w")) {
                if (output == null) throw new IllegalStateException("Не удалось открыть файл для записи.");
                output.write(bytes);
                output.flush();
            }
            JSObject response = new JSObject();
            response.put("uri", uri.toString());
            response.put("fileName", fileName);
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Не удалось записать резервную копию. Выбери другое место хранения.", error);
        }
    }

    @PluginMethod
    public void openFile(PluginCall call) {
        String value = call.getString("uri");
        String mimeType = call.getString("mimeType");
        if (value == null || mimeType == null) {
            call.reject("Не передан адрес файла для открытия.");
            return;
        }
        Uri uri = Uri.parse(value);
        Intent viewIntent = new Intent(Intent.ACTION_VIEW);
        viewIntent.setDataAndType(uri, mimeType);
        viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(viewIntent, "Открыть заявку");
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(chooser);
                call.resolve();
            } catch (ActivityNotFoundException error) {
                call.reject("На устройстве нет приложения для открытия файла XLSX.", error);
            } catch (Exception error) {
                call.reject("Не удалось открыть сохранённый файл.", error);
            }
        });
    }

    private String displayName(Uri uri) {
        Cursor cursor = null;
        try {
            cursor = getContext().getContentResolver().query(uri,
                    new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null);
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                if (index >= 0) return cursor.getString(index);
            }
        } catch (Exception ignored) {
        } finally {
            if (cursor != null) cursor.close();
        }
        String path = DocumentsContract.getTreeDocumentId(uri);
        int slash = path.lastIndexOf('/');
        return slash >= 0 ? path.substring(slash + 1) : path;
    }
}
