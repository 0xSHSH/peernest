package p2p;

public class SignalTest {
    public static void main(String[] args) {
        String[] ticket = App.signal("create","","","offer",0).text().split(":");
        String id = ticket[0], owner = ticket[1];
        assert id.matches("[A-HJ-NP-Z2-9]{10}");
        assert App.signal("offer",id,"","",1).text().equals("offer");
        assert App.signal("cancel",id,"other","",1).status()==403;
        assert App.signal("poll",id,owner,"",1).text().isEmpty();
        assert App.signal("answer",id,"","answer",2).status()==200;
        assert App.signal("answer",id,"","duplicate",3).status()==409;
        assert App.signal("offer",id,"","",4).status()==409;
        assert App.signal("poll",id,"other","",5).status()==403;
        assert App.signal("poll",id,owner,"",5).text().equals("answer");
        assert App.signal("cancel",id,owner,"",6).status()==200;
        assert App.signal("offer",id,"","",7).status()==404;
        id = App.signal("create","","","offer",100).text().split(":")[0];
        assert App.signal("offer",id,"","",600099).status()==200;
        assert App.signal("offer",id,"","",600100).status()==404;
        System.out.println("Signaling checks passed");
    }
}
